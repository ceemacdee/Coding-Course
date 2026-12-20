using System.Diagnostics;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Emit;
using Microsoft.CodeAnalysis.Text;

namespace CodeForge.Runner;

/// <summary>
/// Compiles learner code with the real Roslyn C# compiler and runs it on the .NET WebAssembly runtime.
/// The same engine is used natively by the curriculum validator (tools/validate-csharp).
/// </summary>
public static class Engine
{
    public const string GlobalUsings =
        "global using System;\nglobal using System.IO;\nglobal using System.Collections.Generic;\n" +
        "global using System.Linq;\nglobal using System.Net.Http;\nglobal using System.Threading;\nglobal using System.Threading.Tasks;\n";

    private static List<MetadataReference>? _refs;
    private static int _counter;

    /// <summary>Optional output sink used when running natively (validator). In the browser output goes to JS.</summary>
    public static Action<string, bool>? NativeWrite;
    public static Func<string?>? NativeReadLine;
    public static Func<IEnumerable<MetadataReference>>? NativeReferences;

    private static List<MetadataReference> References
    {
        get
        {
            if (_refs != null) return _refs;
            if (NativeReferences != null) return _refs = NativeReferences().ToList();
            var asm = typeof(Engine).Assembly;
            var list = new List<MetadataReference>();
            foreach (var name in asm.GetManifestResourceNames())
            {
                if (!name.StartsWith("ref/")) continue;
                using var s = asm.GetManifestResourceStream(name)!;
                using var ms = new MemoryStream();
                s.CopyTo(ms);
                list.Add(MetadataReference.CreateFromImage(ms.ToArray(), filePath: name.Substring(4)));
            }
            return _refs = list;
        }
    }

    // Everything runs inside a thread-pool work item. On single-threaded WebAssembly this matters:
    // code that does Task.Run(...).Result (Roslyn's PDB writer does, and so might learner code) can then
    // have the inner task inlined from the local queue instead of failing with "Cannot wait on monitors".
    public static Task<string> Warmup() => Task.Run(() =>
    {
        var sw = Stopwatch.StartNew();
        // Warm up the same path a SUBMIT takes (learner code + test helpers + a test), so the first real
        // submission doesn't pay for parsing the helpers and warming up the compiler.
        var req = new Request
        {
            Mode = "check",
            Files = [new SourceFile { Name = "Warmup.cs", Content = "Console.WriteLine(\"warm\");" }],
            Tests = "using CodeForge.Testing;\npublic static class LessonTests { [Test(\"warm\")] public static void T() => CF.Equal(1, 1); }\n",
        };
        var (_, diags, _) = Compile(req, includeTests: true);
        return JsonSerializer.Serialize(new { ms = sw.ElapsedMilliseconds, errors = diags.Where(d => d.Severity == "error").Select(d => d.Message).ToList() });
    });

    public static Task<string> Execute(string requestJson) => Task.Run(async () =>
    {
        var req = JsonSerializer.Deserialize<Request>(requestJson, JsonOpts)!;
        var result = await ExecuteAsync(req);
        return JsonSerializer.Serialize(result, JsonOpts);
    });

    public static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>Gives every execution its own empty working directory (a fresh virtual "project folder").</summary>
    private static void FreshWorkingDirectory()
    {
        try
        {
            var dir = Path.Combine(Path.GetTempPath(), "codeforge-work", Environment.ProcessId + "-" + Interlocked.Increment(ref _counter));
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);   // never reuse files from an earlier run
            Directory.CreateDirectory(dir);
            Directory.SetCurrentDirectory(dir);
        }
        catch { /* best effort: file lessons still work in the default directory */ }
    }

    public static async Task<Result> ExecuteAsync(Request req)
    {
        var result = new Result();
        if (req.Mode != "check") FreshWorkingDirectory();
        var sw = Stopwatch.StartNew();

        // Fast path for SUBMIT: one compilation of learner code + test helpers + lesson tests. Only when that fails
        // do we compile the learner's files alone, to tell their own errors apart from "something the tests use is
        // missing". This halves the compile work of a typical submission.
        if (req.Mode == "test")
        {
            var (fastAsm, fastDiags, _) = Compile(req, includeTests: true);
            if (fastAsm != null)
            {
                result.Diagnostics = fastDiags.Where(d => d.File is not ("CodeForgeTesting.cs" or "LessonTests.cs")).ToList();
                result.CompileMs = sw.ElapsedMilliseconds;
                result.Phase = "test";
                result.Tests = await RunTests(fastAsm, req);
                result.Ok = result.Tests.Count > 0 && result.Tests.All(t => t.Passed);
                return result;
            }
        }

        // 1. Compile the learner's own files so that their errors are reported against their code.
        var (userAsm, userDiags, userIsLibrary) = Compile(req, includeTests: false);
        result.Diagnostics = userDiags;
        result.CompileMs = sw.ElapsedMilliseconds;
        if (userAsm == null)
        {
            result.Phase = "compile";
            result.Ok = false;
            return result;
        }

        if (req.Mode == "check")
        {
            result.Phase = "compile";
            result.Ok = true;
            return result;
        }

        if (req.Mode == "run")
        {
            result.Phase = "run";
            if ((userIsLibrary || userAsm.EntryPoint == null) && EngineScripts(req) is string engine)
            {
                var runSw0 = Stopwatch.StartNew();
                var w = new HostWriter(false);
                var ew = new HostWriter(true);
                var (o, e) = (Console.Out, Console.Error);
                Console.SetOut(w); Console.SetError(ew);
                try { EnginePreview.Run(userAsm, engine); }
                finally { w.Flush(); ew.Flush(); Console.SetOut(o); Console.SetError(e); }
                result.RunMs = runSw0.ElapsedMilliseconds;
                result.Ok = true;
                return result;
            }
            if (userIsLibrary || userAsm.EntryPoint == null)
            {
                Out("Build succeeded. (There is no Main method or top-level code, so there was nothing to run.)\n", false);
                result.Ok = true;
                return result;
            }
            var writer = new HostWriter(false);
            var errWriter = new HostWriter(true);
            var oldOut = Console.Out; var oldErr = Console.Error;
            Console.SetOut(writer); Console.SetError(errWriter);
            Console.SetIn(req.Stdin != null ? new StringReader(req.Stdin) : new HostReader(writer));
            var runSw = Stopwatch.StartNew();
            try
            {
                await InvokeEntryPoint(userAsm.EntryPoint);
                result.Ok = true;
            }
            catch (Exception ex)
            {
                result.Ok = false;
                result.Exception = DescribeException(ex, req);
            }
            finally
            {
                writer.Flush(); errWriter.Flush();
                Console.SetOut(oldOut); Console.SetError(oldErr); Console.SetIn(TextReader.Null);
            }
            result.RunMs = runSw.ElapsedMilliseconds;
            return result;
        }

        // 2. Test mode, after the combined compile failed: the learner's code compiles alone but not with the tests,
        //    so something the tests use is missing. Report the combined compiler errors.
        result.Phase = "test-compile";
        result.Ok = false;
        result.TestCompileErrors = Compile(req, includeTests: true).diags.Where(d => d.Severity == "error").ToList();
        return result;
    }

    /// <summary>
    /// For async Main / top-level await the compiler's entry point is a synthesized sync wrapper that blocks
    /// (impossible on single-threaded WebAssembly). Find the real async method so it can be awaited.
    /// </summary>
    public static MethodInfo RealEntryPoint(MethodInfo entry)
    {
        if (entry.Name != "<Main>" || entry.DeclaringType == null) return entry;
        var flags = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
        return entry.DeclaringType.GetMethods(flags).FirstOrDefault(m => m.Name == "<Main>$" && typeof(Task).IsAssignableFrom(m.ReturnType))
            ?? entry.DeclaringType.GetMethods(flags).FirstOrDefault(m => m.Name == "Main" && typeof(Task).IsAssignableFrom(m.ReturnType))
            ?? entry;
    }

    private static async Task InvokeEntryPoint(MethodInfo entry)
    {
        entry = RealEntryPoint(entry);
        object?[]? args = entry.GetParameters().Length == 0 ? null : [Array.Empty<string>()];
        object? ret;
        try { ret = entry.Invoke(null, args); }
        catch (TargetInvocationException tie) when (tie.InnerException != null)
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(tie.InnerException).Throw();
            throw;
        }
        if (ret is Task t) await t;
    }

    // Syntax trees are immutable, so the shared sources are parsed once and reused by every compilation.
    private static readonly CSharpParseOptions ParseOptions = new(LanguageVersion.Latest);
    private static readonly Lazy<SyntaxTree> GlobalUsingsTree = new(() =>
        CSharpSyntaxTree.ParseText(SourceText.From(GlobalUsings, Encoding.UTF8), ParseOptions, path: "GlobalUsings.g.cs"));

    // The test helpers (CodeForge.Testing) are a normal assembly built with the runner. Roslyn compiles each lesson's
    // tests against its metadata, embedded as the resource "testing.dll". Their static state (EntryPoint,
    // UserAssembly, Source) is reset by RunTests before every run.
    private static readonly Lazy<(Assembly Asm, MetadataReference Ref)> TestingLibrary = new(() =>
    {
        using var s = typeof(Engine).Assembly.GetManifestResourceStream("testing.dll")
            ?? throw new InvalidOperationException("The CodeForge test helpers are missing from the build.");
        using var ms = new MemoryStream();
        s.CopyTo(ms);
        return (typeof(CodeForge.Testing.CF).Assembly, MetadataReference.CreateFromImage(ms.ToArray(), filePath: "CodeForge.Testing.dll"));
    });

    private static readonly Regex EngineUsing = new(@"^\s*using\s+(Godot|UnityEngine)\s*;", RegexOptions.Multiline);

    /// <summary>"Godot" or "Unity" when the learner's files are game-engine scripts (they import the engine's namespace).</summary>
    public static string? EngineScripts(Request req)
    {
        foreach (var f in req.Files)
        {
            var m = EngineUsing.Match(f.Content ?? "");
            if (m.Success) return m.Groups[1].Value == "Godot" ? "Godot" : "Unity";
        }
        return null;
    }

    public static (Assembly? asm, List<Diag> diags, bool isLibrary) Compile(Request req, bool includeTests)
    {
        var parse = ParseOptions;
        // Godot and Unity projects have no implicit global usings, so engine scripts are compiled without ours: the
        // learner writes the same using lines as in the real editor (and UnityEngine.Random doesn't clash with System.Random).
        var trees = new List<SyntaxTree>();
        if (EngineScripts(req) == null) trees.Add(GlobalUsingsTree.Value);
        foreach (var f in req.Files.Where(f => f.Name.EndsWith(".cs", StringComparison.OrdinalIgnoreCase)))
            trees.Add(CSharpSyntaxTree.ParseText(SourceText.From(f.Content ?? "", Encoding.UTF8), parse, path: f.Name));
        if (includeTests)
        {
            trees.Add(CSharpSyntaxTree.ParseText(SourceText.From(req.Tests ?? "", Encoding.UTF8), parse, path: "LessonTests.cs"));
        }

        var name = "LearnerProgram" + Interlocked.Increment(ref _counter);
        CSharpCompilationOptions Options(OutputKind kind) => new CSharpCompilationOptions(kind)
            .WithOptimizationLevel(OptimizationLevel.Debug)
            .WithNullableContextOptions(NullableContextOptions.Annotations)
            .WithAllowUnsafe(true)
            .WithConcurrentBuild(false);

        // The helper assembly also holds the simulated Godot and Unity APIs, so it is referenced for RUN too.
        var references = References.Append(TestingLibrary.Value.Ref).ToList();
        var compilation = CSharpCompilation.Create(name, trees, references, Options(OutputKind.ConsoleApplication));
        var all = compilation.GetDiagnostics();
        bool isLibrary = false;
        // No Main and no top-level statements: build as a class library instead (e.g. "write a class" lessons).
        if (all.Any(d => d.Id == "CS5001"))
        {
            compilation = CSharpCompilation.Create(name, trees, references, Options(OutputKind.DynamicallyLinkedLibrary));
            isLibrary = true;
        }

        using var pe = new MemoryStream();
        using var pdb = new MemoryStream();
        var emit = compilation.Emit(pe, pdb, options: new EmitOptions(debugInformationFormat: DebugInformationFormat.PortablePdb));
        var diags = emit.Diagnostics
            .Where(d => d.Severity is DiagnosticSeverity.Error or DiagnosticSeverity.Warning)
            .Where(d => d.Location.SourceTree?.FilePath != "GlobalUsings.g.cs")
            .Where(d => includeTests || d.Location.SourceTree?.FilePath is not ("CodeForgeTesting.cs" or "LessonTests.cs"))
            .OrderByDescending(d => d.Severity).ThenBy(d => d.Location.SourceSpan.Start)
            .Take(50)
            .Select(ToDiag).ToList();
        if (!emit.Success) return (null, diags, isLibrary);
        var pdbBytes = pdb.ToArray();
        var asm = Assembly.Load(pe.ToArray(), pdbBytes);
        lock (Pdbs) Pdbs[asm] = pdbBytes;
        return (asm, diags, isLibrary);
    }

    private static Diag ToDiag(Diagnostic d)
    {
        var span = d.Location.GetLineSpan();
        return new Diag
        {
            Id = d.Id,
            Severity = d.Severity == DiagnosticSeverity.Error ? "error" : "warning",
            Message = d.GetMessage(),
            File = d.Location.SourceTree?.FilePath ?? "",
            Line = span.StartLinePosition.Line + 1,
            Column = span.StartLinePosition.Character + 1,
            EndLine = span.EndLinePosition.Line + 1,
            EndColumn = span.EndLinePosition.Character + 1,
        };
    }

    private static readonly Dictionary<Assembly, byte[]> Pdbs = new();

    /// <summary>Builds a readable stack trace with file/line info by reading sequence points from our own PDB.</summary>
    private static (string stack, string? file, int? line) MapStack(Exception ex)
    {
        var lines = new List<string>();
        string? firstFile = null; int? firstLine = null;
        StackFrame[] frames;
        try { frames = new StackTrace(ex, false).GetFrames(); } catch { frames = []; }
        foreach (var frame in frames)
        {
            var m = frame.GetMethod();
            if (m == null) continue;
            var asm = m.Module.Assembly;
            byte[]? pdb;
            lock (Pdbs) Pdbs.TryGetValue(asm, out pdb);
            var name = PrettyMethod(m);
            if (pdb == null)
            {
                var ns = m.DeclaringType?.Namespace ?? "";
                if (ns.StartsWith("CodeForge") || ns.StartsWith("System.Reflection") || ns.StartsWith("System.Runtime")) continue;
                lines.Add($"   at {name}");
                continue;
            }
            if (m.DeclaringType?.Namespace == "CodeForge.Testing" || m.DeclaringType?.Name == "LessonTests") continue;
            var (file, line) = Locate(pdb, m.MetadataToken, frame.GetILOffset());
            if (file != null && firstFile == null) { firstFile = file; firstLine = line; }
            lines.Add(file != null ? $"   at {name} in {file}:line {line}" : $"   at {name}");
        }
        return (string.Join("\n", lines.Take(12)), firstFile, firstLine);
    }

    private static (string? file, int line) Locate(byte[] pdb, int methodToken, int ilOffset)
    {
        try
        {
            using var provider = System.Reflection.Metadata.MetadataReaderProvider.FromPortablePdbImage(System.Collections.Immutable.ImmutableArray.Create(pdb));
            var reader = provider.GetMetadataReader();
            var handle = System.Reflection.Metadata.Ecma335.MetadataTokens.MethodDebugInformationHandle(methodToken & 0xFFFFFF);
            var info = reader.GetMethodDebugInformation(handle);
            System.Reflection.Metadata.SequencePoint? best = null, first = null;
            foreach (var sp in info.GetSequencePoints())
            {
                if (sp.IsHidden) continue;
                first ??= sp;
                if (sp.Offset <= ilOffset) best = sp; else break;
            }
            best ??= first;
            if (best == null) return (null, 0);
            var doc = reader.GetDocument(best.Value.Document);
            return (Path.GetFileName(reader.GetString(doc.Name)), best.Value.StartLine);
        }
        catch { return (null, 0); }
    }

    /// <summary>Turns compiler-generated names like Program.&lt;&lt;Main&gt;$&gt;g__Add|0_0 into Add.</summary>
    public static string PrettyMethod(MethodBase m)
    {
        string Clean(string n)
        {
            var g = n.IndexOf("g__", StringComparison.Ordinal);
            if (g >= 0) { n = n.Substring(g + 3); var bar = n.IndexOf('|'); if (bar >= 0) n = n.Substring(0, bar); return n; }
            if (n == "<Main>$") return "Main (top-level code)";
            if (n.StartsWith("<") && n.Contains('>')) n = n.Substring(1, n.IndexOf('>') - 1);
            return n;
        }
        var type = m.DeclaringType;
        var method = m.Name;
        // async/iterator state machines: MoveNext inside a nested <Name>d__N type
        if (method == "MoveNext" && type != null && type.Name.StartsWith("<")) { method = type.Name; type = type.DeclaringType; }
        var typeName = type == null ? "" : (type.Name.StartsWith("<") ? Clean(type.Name) : type.Name);
        var mn = Clean(method);
        if (mn == "Main (top-level code)") return mn;
        return (typeName.Length > 0 ? typeName + "." : "") + mn + "()";
    }

    private static readonly Regex LineRx = new(@"in (?<file>[^:\n]+?):line (?<line>\d+)", RegexOptions.Compiled);

    private static ExceptionInfo DescribeException(Exception ex, Request req)
    {
        while (ex is TargetInvocationException { InnerException: not null } tie) ex = tie.InnerException;
        if (ex is AggregateException { InnerExceptions.Count: 1 } ae) ex = ae.InnerExceptions[0];
        var (stack, file, line) = MapStack(ex);
        return new ExceptionInfo { Type = ex.GetType().FullName ?? ex.GetType().Name, Message = ex.Message, Stack = stack, File = file, Line = line };
    }

    private static async Task<List<TestResult>> RunTests(Assembly asm, Request req)
    {
        var results = new List<TestResult>();
        var cf = TestingLibrary.Value.Asm.GetType("CodeForge.Testing.CF");
        cf?.GetField("EntryPoint", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)?.SetValue(null, asm.EntryPoint);
        cf?.GetField("Source", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)?.SetValue(null,
            string.Join("\n", req.Files.Where(f => f.Name.EndsWith(".cs")).Select(f => f.Content)));
        cf?.GetField("UserAssembly", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)?.SetValue(null, asm);

        var methods = asm.GetTypes()
            .SelectMany(t => t.GetMethods(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic))
            .Select(m => (m, attr: m.GetCustomAttributes().FirstOrDefault(a => a.GetType().FullName == "CodeForge.Testing.TestAttribute")))
            .Where(x => x.attr != null)
            .OrderBy(x => x.m.MetadataToken)
            .ToList();

        var oldOut = Console.Out; var oldErr = Console.Error;
        foreach (var (m, attr) in methods)
        {
            var at = attr!.GetType();
            var tr = new TestResult
            {
                Name = (string?)at.GetProperty("Name")?.GetValue(attr) ?? m.Name,
                Hidden = (bool)(at.GetProperty("Hidden")?.GetValue(attr) ?? false),
                Hint = (string?)at.GetProperty("Hint")?.GetValue(attr),
            };
            var captured = new StringWriter();
            Console.SetOut(captured); Console.SetError(captured); Console.SetIn(new StringReader(""));
            var sw = Stopwatch.StartNew();
            try
            {
                var ret = m.Invoke(null, null);
                if (ret is Task t) await t;
                tr.Passed = true;
            }
            catch (Exception ex)
            {
                while (ex is TargetInvocationException { InnerException: not null } tie) ex = tie.InnerException;
                tr.Passed = false;
                if (ex.GetType().FullName == "CodeForge.Testing.TestFailure")
                {
                    tr.Message = ex.Message;
                    tr.Expected = (string?)ex.GetType().GetProperty("Expected")?.GetValue(ex);
                    tr.Actual = (string?)ex.GetType().GetProperty("Actual")?.GetValue(ex);
                    var inner = ex.InnerException;
                    if (inner != null) tr.Exception = DescribeException(inner, req);
                }
                else
                {
                    tr.Exception = DescribeException(ex, req);
                    tr.Message = $"Your code threw {tr.Exception.Type}: {tr.Exception.Message}";
                }
            }
            finally
            {
                Console.SetOut(oldOut); Console.SetError(oldErr); Console.SetIn(TextReader.Null);
            }
            tr.Ms = sw.ElapsedMilliseconds;
            var o = captured.ToString();
            if (o.Length > 4000) o = o.Substring(0, 4000) + "\n… (output truncated)";
            tr.Output = o;
            results.Add(tr);
        }
        return results;
    }

    internal static void Out(string text, bool isError)
    {
        if (NativeWrite != null) NativeWrite(text, isError);
        else Host.Write(text, isError);
    }

    internal static string? In()
    {
        if (NativeReadLine != null) return NativeReadLine();
        return Host.ReadLine();
    }
}

/// <summary>Streams console output to the page, batching writes to keep the worker fast.</summary>
internal sealed class HostWriter(bool isError) : TextWriter
{
    private readonly StringBuilder _buf = new();
    private readonly Stopwatch _sinceFlush = Stopwatch.StartNew();
    public override Encoding Encoding => Encoding.UTF8;

    public override void Write(char value)
    {
        _buf.Append(value);
        MaybeFlush(value == '\n');
    }

    public override void Write(string? value)
    {
        if (string.IsNullOrEmpty(value)) return;
        _buf.Append(value);
        MaybeFlush(value.Contains('\n'));
    }

    public override void Write(char[] buffer, int index, int count)
    {
        _buf.Append(buffer, index, count);
        MaybeFlush(Array.IndexOf(buffer, '\n', index, count) >= 0);
    }

    private void MaybeFlush(bool newline)
    {
        if (_buf.Length > 8192 || (newline && _sinceFlush.ElapsedMilliseconds > 30)) Flush();
    }

    public override void Flush()
    {
        if (_buf.Length == 0) return;
        Engine.Out(_buf.ToString(), isError);
        _buf.Clear();
        _sinceFlush.Restart();
    }
}

/// <summary>Reads lines typed by the learner in the console panel.</summary>
internal sealed class HostReader(HostWriter output) : TextReader
{
    private string? _pending;
    private int _pos;
    private bool _eof;

    public override string? ReadLine()
    {
        if (_pending != null && _pos < _pending.Length)
        {
            var rest = _pending.Substring(_pos).TrimEnd('\n');
            _pending = null;
            return rest;
        }
        _pending = null;
        if (_eof) return null;
        output.Flush();
        var line = Engine.In();
        if (line == null) _eof = true;
        return line;
    }

    public override int Peek()
    {
        if (!Fill()) return -1;
        return _pending![_pos];
    }

    public override int Read()
    {
        if (!Fill()) return -1;
        return _pending![_pos++];
    }

    private bool Fill()
    {
        if (_pending != null && _pos < _pending.Length) return true;
        if (_eof) return false;
        output.Flush();
        var line = Engine.In();
        if (line == null) { _eof = true; return false; }
        _pending = line + "\n";
        _pos = 0;
        return true;
    }
}

public sealed class SourceFile
{
    public string Name { get; set; } = "Program.cs";
    public string? Content { get; set; }
}

public sealed class Request
{
    public string Mode { get; set; } = "run";
    public List<SourceFile> Files { get; set; } = [];
    public string? Tests { get; set; }
    public string? Stdin { get; set; }
}

public sealed class Diag
{
    public string Id { get; set; } = "";
    public string Severity { get; set; } = "error";
    public string Message { get; set; } = "";
    public string File { get; set; } = "";
    public int Line { get; set; }
    public int Column { get; set; }
    public int EndLine { get; set; }
    public int EndColumn { get; set; }
}

public sealed class ExceptionInfo
{
    public string Type { get; set; } = "";
    public string Message { get; set; } = "";
    public string? Stack { get; set; }
    public string? File { get; set; }
    public int? Line { get; set; }
}

public sealed class TestResult
{
    public string Name { get; set; } = "";
    public bool Passed { get; set; }
    public bool Hidden { get; set; }
    public string? Message { get; set; }
    public string? Expected { get; set; }
    public string? Actual { get; set; }
    public string? Hint { get; set; }
    public string? Output { get; set; }
    public ExceptionInfo? Exception { get; set; }
    public long Ms { get; set; }
}

public sealed class Result
{
    public bool Ok { get; set; }
    public string Phase { get; set; } = "compile";
    public List<Diag> Diagnostics { get; set; } = [];
    public List<Diag>? TestCompileErrors { get; set; }
    public ExceptionInfo? Exception { get; set; }
    public List<TestResult>? Tests { get; set; }
    public long CompileMs { get; set; }
    public long RunMs { get; set; }
}

/// <summary>
/// RUN for Godot and Unity scripts. Engine scripts have no Main method: the engine creates them. So that RUN still
/// shows something, each script class is put on its own in an empty simulated scene for one second of game time,
/// and its prints and resulting position/rotation are shown. SUBMIT runs the lesson's full scenes.
/// </summary>
internal static class EnginePreview
{
    public static void Run(Assembly asm, string engine)
    {
        Type[] types;
        try { types = asm.GetTypes(); } catch (ReflectionTypeLoadException ex) { types = ex.Types.Where(t => t != null).ToArray()!; }
        bool godot = engine == "Godot";
        var scripts = types.Where(t => t.IsClass && !t.IsAbstract && !t.IsNested && t.GetConstructor(Type.EmptyTypes) != null
            && (godot ? typeof(Godot.Node).IsAssignableFrom(t) : typeof(UnityEngine.MonoBehaviour).IsAssignableFrom(t))).Take(6).ToList();
        Console.WriteLine($"Build succeeded. {engine} scripts have no Main method: the {engine} engine creates and runs them.");
        if (scripts.Count == 0) { Console.WriteLine("There is no script class to preview."); return; }
        Console.WriteLine($"Preview: each script on its own in an empty scene for 1 second, with no keys pressed. Press Submit to test it in the lesson's full scene.\n");
        foreach (var t in scripts)
        {
            Console.WriteLine($"▶ {t.Name}");
            try
            {
                string state = godot ? PreviewGodot(t) : PreviewUnity(t);
                Console.WriteLine($"  after 1 second: {state}");
            }
            catch (Exception ex)
            {
                while (ex is TargetInvocationException { InnerException: not null } tie) ex = tie.InnerException;
                Console.WriteLine($"  The preview stopped with {ex.GetType().Name}: {ex.Message}");
                Console.WriteLine("  (Scripts that need other nodes or objects, Inspector values or key presses from their scene can't run alone. Submit runs them in a full scene.)");
            }
        }
    }

    private static string PreviewGodot(Type t)
    {
        var node = (Godot.Node)Activator.CreateInstance(t)!;
        CodeForge.Sim.GodotSim.Start(node);
        CodeForge.Sim.GodotSim.Frames(60);
        var parts = new List<string>();
        if (node is Godot.Node2D n2) { parts.Add($"Position {n2.Position}"); parts.Add($"RotationDegrees {n2.RotationDegrees:0.##}"); }
        if (node is Godot.CharacterBody2D cb) parts.Add($"Velocity {cb.Velocity}");
        if (node.IsQueuedForDeletion() || !node.IsInsideTree()) parts.Add("(removed from the scene)");
        return parts.Count > 0 ? string.Join(", ", parts) : "no errors";
    }

    private static string PreviewUnity(Type t)
    {
        var sim = CodeForge.Sim.UnitySim.Start();
        var go = new UnityEngine.GameObject(t.Name);
        go.AddComponent(t);
        sim.Seconds(1f);
        if (go == null) return "the GameObject was destroyed";
        return $"position {go.transform.position}, rotation {go.transform.eulerAngles}";
    }
}

