// CodeForge testing helpers (CF). Built once as the CodeForge.Testing assembly; every lesson's tests compile against it.
#nullable enable
using System.Collections;
using System.Globalization;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;

namespace CodeForge.Testing
{
    [AttributeUsage(AttributeTargets.Method)]
    public sealed class TestAttribute : Attribute
    {
        public TestAttribute(string name) { Name = name; }
        public string Name { get; }
        public bool Hidden { get; set; }
        public string? Hint { get; set; }
    }

    public sealed class TestFailure : Exception
    {
        public TestFailure(string message, string? expected = null, string? actual = null, Exception? inner = null)
            : base(message, inner) { Expected = expected; Actual = actual; }
        public string? Expected { get; }
        public string? Actual { get; }
    }

    public static class CF
    {
        public static MethodInfo? EntryPoint;
        public static Assembly? UserAssembly;
        public static string Source = "";

        // ───────────────────────── running the program ─────────────────────────

        /// <summary>Runs the learner's whole program with the given console input and returns what it printed.</summary>
        public static string Run(string input = "")
        {
            var (ret, output, restore) = StartRun(input);
            try
            {
                if (ret is Task t)
                {
                    if (!t.IsCompleted) throw new TestFailure("This program is asynchronous; the lesson test should use CF.RunAsync.");
                    t.GetAwaiter().GetResult();
                }
            }
            catch (Exception ex) { throw Crash(ex); }
            finally { restore(); }
            return output.ToString();
        }

        public static async Task<string> RunAsync(string input = "")
        {
            var (ret, output, restore) = StartRun(input);
            try { if (ret is Task t) await t; }
            catch (Exception ex) { throw Crash(ex); }
            finally { restore(); }
            return output.ToString();
        }

        /// <summary>Runs an action (e.g. a few simulated game frames) and returns everything it printed.</summary>
        public static string Capture(Action action)
        {
            var oldOut = Console.Out; var oldErr = Console.Error;
            var output = new StringWriter();
            Console.SetOut(output); Console.SetError(output);
            try { action(); }
            catch (Exception ex) { throw Crash(ex, output.ToString()); }
            finally { Console.SetOut(oldOut); Console.SetError(oldErr); }
            return output.ToString();
        }

        private static (object? ret, StringWriter output, Action restore) StartRun(string input)
        {
            if (EntryPoint == null)
                throw new TestFailure("Your code has no program to run. Make sure you have top-level statements or a static Main method.");
            var oldOut = Console.Out; var oldErr = Console.Error;
            var output = new StringWriter();
            Console.SetOut(output); Console.SetError(output); Console.SetIn(new StringReader(input ?? ""));
            Action restore = () => { Console.SetOut(oldOut); Console.SetIn(TextReader.Null); Console.SetError(oldErr); };
            var entry = EntryPoint;
            if (entry.Name == "<Main>" && entry.DeclaringType != null)
            {
                var fl = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
                entry = entry.DeclaringType.GetMethods(fl).FirstOrDefault(m => (m.Name == "<Main>$" || m.Name == "Main") && typeof(Task).IsAssignableFrom(m.ReturnType)) ?? entry;
            }
            object?[]? args = entry.GetParameters().Length == 0 ? null : new object?[] { Array.Empty<string>() };
            try { return (entry.Invoke(null, args), output, restore); }
            catch (Exception ex) { restore(); throw Crash(ex, output.ToString()); }
        }

        private static Exception Crash(Exception ex, string? outputSoFar = null)
        {
            while (ex is TargetInvocationException { InnerException: not null } tie) ex = tie.InnerException;
            if (ex is TestFailure) return ex;
            var msg = $"Your program crashed with {ex.GetType().Name}: {ex.Message}";
            if (ex is InvalidOperationException && ex.Message.Contains("ReadLine"))
                msg += " (It may have tried to read more input than the test provided.)";
            return new TestFailure(msg, null, outputSoFar, ex);
        }

        // ───────────────────────── finding the learner's code ─────────────────────────

        private const BindingFlags All = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance;

        public static Type Type(string name)
        {
            var types = UserTypes().ToList();
            var t = types.FirstOrDefault(x => x.FullName == name) ?? types.FirstOrDefault(x => x.Name == name)
                    ?? types.FirstOrDefault(x => x.Name.StartsWith(name + "`"));
            if (t == null) throw new TestFailure($"I couldn't find a type named '{name}'. Check the spelling and capitalisation.");
            return t;
        }

        public static bool HasType(string name) => UserTypes().Any(x => x.Name == name || x.FullName == name);

        private static IEnumerable<Type> UserTypes() =>
            (UserAssembly?.GetTypes() ?? System.Type.EmptyTypes)
                .Where(t => t.Namespace != "CodeForge.Testing" && t.Name != "LessonTests" && !t.Name.StartsWith("<"));

        /// <summary>Finds a static method (including a method declared next to top-level statements).</summary>
        public static MethodInfo Method(string typeName, string methodName, int argCount = -1)
        {
            var t = Type(typeName);
            var candidates = t.GetMethods(All).Where(m => m.Name == methodName || m.Name.Contains("g__" + methodName + "|")).ToList();
            if (candidates.Count == 0)
                throw new TestFailure($"I couldn't find a method named '{methodName}' in '{typeName}'. Check the name and capitalisation.");
            if (argCount >= 0)
            {
                var exact = candidates.Where(m => m.GetParameters().Length == argCount).ToList();
                if (exact.Count == 0)
                    throw new TestFailure($"'{methodName}' should take {argCount} parameter(s), but yours takes {candidates[0].GetParameters().Length}.");
                candidates = exact;
            }
            return candidates[0];
        }

        /// <summary>Finds a static method anywhere in the learner's code (top-level function, Program, or any class).</summary>
        public static MethodInfo Function(string methodName, int argCount = -1)
        {
            foreach (var t in UserTypes())
                foreach (var m in t.GetMethods(All | BindingFlags.DeclaredOnly))
                    if ((m.Name == methodName || m.Name.Contains("g__" + methodName + "|")) && m.IsStatic
                        && (argCount < 0 || m.GetParameters().Length == argCount))
                        return m;
            throw new TestFailure($"I couldn't find a method named '{methodName}'" +
                (argCount >= 0 ? $" that takes {argCount} parameter(s)" : "") + ". Check the name, capitalisation and parameters.");
        }

        public static object? Call(string methodName, params object?[] args) => Invoke(null, Function(methodName, args.Length), args);
        public static T Call<T>(string methodName, params object?[] args) => (T)Convert(Call(methodName, args), typeof(T))!;
        public static object? CallOn(string typeName, string methodName, params object?[] args) => Invoke(null, Method(typeName, methodName, args.Length), args);

        public static object New(string typeName, params object?[] args)
        {
            var t = Type(typeName);
            var ctors = t.GetConstructors(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
                .Where(c => c.GetParameters().Length == args.Length).ToList();
            if (ctors.Count == 0)
            {
                if (args.Length == 0 && t.IsValueType) return Activator.CreateInstance(t)!;
                throw new TestFailure($"'{typeName}' needs a constructor that takes {args.Length} argument(s).");
            }
            foreach (var c in ctors.OrderBy(c => ConversionCost(c.GetParameters(), args)))
            {
                var converted = TryConvertArgs(c.GetParameters(), args);
                if (converted == null) continue;
                try { return c.Invoke(converted); }
                catch (TargetInvocationException tie) { throw Rethrow(tie, $"constructing {typeName}"); }
            }
            throw new TestFailure($"I couldn't call the constructor of '{typeName}' with ({Describe(args)}). Check the parameter types.");
        }

        public static object? Invoke(object? target, string methodName, params object?[] args)
        {
            if (target == null) throw new TestFailure($"Tried to call '{methodName}' on null.");
            var t = target.GetType();
            var methods = t.GetMethods(All).Where(m => m.Name == methodName && m.GetParameters().Length == args.Length)
                .OrderBy(m => ConversionCost(m.GetParameters(), args)).ToList();
            if (methods.Count == 0) throw new TestFailure($"'{t.Name}' needs a method named '{methodName}' that takes {args.Length} argument(s).");
            return Invoke(target, methods[0], args);
        }

        public static object? Invoke(object? target, MethodInfo m, object?[] args)
        {
            var converted = TryConvertArgs(m.GetParameters(), args)
                ?? throw new TestFailure($"'{m.Name}' couldn't be called with ({Describe(args)}). Check its parameter types.");
            try
            {
                var ret = m.Invoke(target, converted);
                if (ret is Task t && t.IsCompleted)
                {
                    t.GetAwaiter().GetResult();
                    var rp = t.GetType().GetProperty("Result");
                    if (rp != null && t.GetType().IsGenericType) return rp.GetValue(t);
                }
                return ret;
            }
            catch (TargetInvocationException tie) { throw Rethrow(tie, $"calling {PrettyName(m)}"); }
        }

        private static Exception Rethrow(TargetInvocationException tie, string doing)
        {
            var ex = tie.InnerException ?? tie;
            if (ex is TestFailure) return ex;
            return new TestFailure($"Your code threw {ex.GetType().Name} while {doing}: {ex.Message}", null, null, ex);
        }

        private static string PrettyName(MethodInfo m)
        {
            var n = m.Name;
            var i = n.IndexOf("g__", StringComparison.Ordinal);
            if (i >= 0) { n = n.Substring(i + 3); n = n.Substring(0, n.IndexOf('|')); }
            return n + "(...)";
        }

        public static object? Get(object target, string member)
        {
            var t = target as Type ?? target.GetType();
            var inst = target is Type ? null : target;
            var p = t.GetProperty(member, All);
            if (p != null) { try { return p.GetValue(inst); } catch (TargetInvocationException tie) { throw Rethrow(tie, $"reading {member}"); } }
            var f = t.GetField(member, All);
            if (f != null) return f.GetValue(inst);
            throw new TestFailure($"'{t.Name}' needs a property or field named '{member}'.");
        }

        public static void Set(object target, string member, object? value)
        {
            var t = target.GetType();
            var p = t.GetProperty(member, All);
            if (p != null)
            {
                if (p.SetMethod == null) throw new TestFailure($"The property '{member}' can't be set.");
                try { p.SetValue(target, Convert(value, p.PropertyType)); return; }
                catch (TargetInvocationException tie) { throw Rethrow(tie, $"setting {member}"); }
            }
            var f = t.GetField(member, All);
            if (f != null) { f.SetValue(target, Convert(value, f.FieldType)); return; }
            throw new TestFailure($"'{t.Name}' needs a property or field named '{member}'.");
        }

        public static bool HasMember(object targetOrType, string member)
        {
            var t = targetOrType as Type ?? targetOrType.GetType();
            return t.GetMember(member, All).Length > 0;
        }

        /// <summary>How many arguments would need converting (exact matches are preferred; impossible = large).</summary>
        private static int ConversionCost(ParameterInfo[] ps, object?[] args)
        {
            int cost = 0;
            for (int i = 0; i < ps.Length && i < args.Length; i++)
            {
                var to = ps[i].ParameterType.IsByRef ? ps[i].ParameterType.GetElementType()! : ps[i].ParameterType;
                if (args[i] == null || to.IsInstanceOfType(args[i])) continue;
                try { Convert(args[i], to); cost += 1; } catch { cost += 1000; }
            }
            return cost;
        }

        private static object?[]? TryConvertArgs(ParameterInfo[] ps, object?[] args)
        {
            if (ps.Length != args.Length) return null;
            var result = new object?[args.Length];
            for (int i = 0; i < args.Length; i++)
            {
                try { result[i] = Convert(args[i], ps[i].ParameterType); }
                catch { return null; }
            }
            return result;
        }

        private static object? Convert(object? value, Type to)
        {
            if (to.IsByRef) to = to.GetElementType()!;
            if (value == null) return null;
            if (to.IsInstanceOfType(value)) return value;
            var under = Nullable.GetUnderlyingType(to) ?? to;
            if (under.IsEnum && value is string s) return Enum.Parse(under, s);
            if (under == typeof(string) || value is string) throw new InvalidCastException();
            if (under == typeof(char) || value is char) throw new InvalidCastException();
            if (value is IConvertible && typeof(IConvertible).IsAssignableFrom(under))
                return System.Convert.ChangeType(value, under, CultureInfo.InvariantCulture);
            throw new InvalidCastException();
        }

        // ───────────────────────── assertions ─────────────────────────

        public static void Equal<T>(T expected, T actual, string what = "Value")
        {
            if (!AreEqual(expected, actual))
                throw new TestFailure($"{what} is not what was expected.", Show(expected), Show(actual));
        }

        public static void Equal(object? expected, object? actual, string what = "Value")
        {
            if (!AreEqual(expected, actual))
                throw new TestFailure($"{what} is not what was expected.", Show(expected), Show(actual));
        }

        public static void Near(double expected, object? actual, double tolerance = 1e-6, string what = "Value")
        {
            double a;
            try { a = System.Convert.ToDouble(actual, CultureInfo.InvariantCulture); }
            catch { throw new TestFailure($"{what} should be a number.", Show(expected), Show(actual)); }
            if (Math.Abs(expected - a) > tolerance)
                throw new TestFailure($"{what} is not close enough to the expected value.", Show(expected), Show(a));
        }

        public static void True(bool condition, string message)
        {
            if (!condition) throw new TestFailure(message);
        }

        public static void False(bool condition, string message) => True(!condition, message);

        public static void Sequence<T>(IEnumerable<T> expected, IEnumerable<T>? actual, string what = "Sequence")
        {
            if (actual == null) throw new TestFailure($"{what} was null.", Show(expected), "null");
            var e = expected.ToList(); var a = actual.ToList();
            if (e.Count != a.Count || !e.Zip(a).All(p => AreEqual(p.First, p.Second)))
                throw new TestFailure($"{what} is not what was expected.", Show(e), Show(a));
        }

        public static void Output(string expected, string actual, string what = "Program output")
        {
            var e = Normalize(expected); var a = Normalize(actual);
            if (e == a) return;
            var el = e.Split('\n'); var al = a.Split('\n');
            string detail = "";
            for (int i = 0; i < Math.Max(el.Length, al.Length); i++)
            {
                var x = i < el.Length ? el[i] : null; var y = i < al.Length ? al[i] : null;
                if (x == y) continue;
                if (x == null) detail = $" Line {i + 1} is extra: \"{y}\".";
                else if (y == null) detail = $" Line {i + 1} is missing: expected \"{x}\".";
                else detail = $" Line {i + 1} differs: expected \"{x}\" but got \"{y}\"." + CaseHint(x, y);
                break;
            }
            throw new TestFailure($"{what} doesn't match.{detail}", e, a);
        }

        public static void OutputContains(string needle, string actual, string what = "Program output")
        {
            if (!Normalize(actual).Contains(Normalize(needle)))
                throw new TestFailure($"{what} should contain \"{needle}\".", needle, Normalize(actual));
        }

        public static void Throws<TEx>(Action action, string what) where TEx : Exception
        {
            try { action(); }
            catch (Exception ex)
            {
                while (ex is TargetInvocationException { InnerException: not null } tie) ex = tie.InnerException;
                if (ex is TestFailure tf && tf.InnerException != null) ex = tf.InnerException;
                if (ex is TEx) return;
                throw new TestFailure($"{what}: expected {typeof(TEx).Name} but got {ex.GetType().Name} ({ex.Message}).", typeof(TEx).Name, ex.GetType().Name);
            }
            throw new TestFailure($"{what}: expected {typeof(TEx).Name} to be thrown, but nothing was thrown.", typeof(TEx).Name, "no exception");
        }

        /// <summary>Strips comments and string literals so structural checks only look at real code.</summary>
        public static string Code => StripCommentsAndStrings(Source);

        public static void SourceContains(string text, string message) => True(Code.Contains(text), message);
        public static void SourceLacks(string text, string message) => True(!Code.Contains(text), message);
        public static void SourceMatches(string pattern, string message) => True(Regex.IsMatch(Code, pattern), message);

        // ───────────────────────── formatting ─────────────────────────

        public static string Normalize(string s)
        {
            var lines = (s ?? "").Replace("\r\n", "\n").Split('\n').Select(l => l.TrimEnd());
            return string.Join("\n", lines).TrimEnd('\n');
        }

        private static string CaseHint(string x, string y)
        {
            if (string.Equals(x, y, StringComparison.OrdinalIgnoreCase)) return " (Check upper/lower case.)";
            if (x.Replace(" ", "") == y.Replace(" ", "")) return " (Check the spaces.)";
            return "";
        }

        public static bool AreEqual(object? a, object? b)
        {
            if (a == null || b == null) return a == null && b == null;
            if (a is string || b is string) return Equals(a.ToString(), b.ToString()) && a.GetType() == b.GetType();
            if (IsNumber(a) && IsNumber(b))
            {
                var da = System.Convert.ToDouble(a, CultureInfo.InvariantCulture);
                var db = System.Convert.ToDouble(b, CultureInfo.InvariantCulture);
                return Math.Abs(da - db) < 1e-9;
            }
            if (a is IEnumerable ea && b is IEnumerable eb)
            {
                var la = ea.Cast<object?>().ToList(); var lb = eb.Cast<object?>().ToList();
                return la.Count == lb.Count && la.Zip(lb).All(p => AreEqual(p.First, p.Second));
            }
            return a.Equals(b);
        }

        private static bool IsNumber(object o) => o is sbyte or byte or short or ushort or int or uint or long or ulong or float or double or decimal;

        public static string Show(object? v)
        {
            switch (v)
            {
                case null: return "null";
                case string s: return "\"" + s + "\"";
                case char c: return "'" + c + "'";
                case bool b: return b ? "true" : "false";
                case double d: return d.ToString(CultureInfo.InvariantCulture);
                case float f: return f.ToString(CultureInfo.InvariantCulture);
                case decimal m: return m.ToString(CultureInfo.InvariantCulture) + "m";
                case IDictionary dict:
                    var parts = new List<string>();
                    foreach (DictionaryEntry kv in dict) parts.Add(Show(kv.Key) + ": " + Show(kv.Value));
                    return "{ " + string.Join(", ", parts) + " }";
                case IEnumerable e: return "[" + string.Join(", ", e.Cast<object?>().Select(Show)) + "]";
                default: return System.Convert.ToString(v, CultureInfo.InvariantCulture) ?? "";
            }
        }

        private static string Describe(object?[] args) => string.Join(", ", args.Select(Show));

        /// <summary>Removes comments and string contents, but keeps the code inside interpolation holes.</summary>
        private static string StripCommentsAndStrings(string src)
        {
            var sb = new StringBuilder();
            int i = 0;
            while (i < src.Length)
            {
                char c = src[i];
                if (c == '/' && i + 1 < src.Length && src[i + 1] == '/') { while (i < src.Length && src[i] != '\n') i++; continue; }
                if (c == '/' && i + 1 < src.Length && src[i + 1] == '*') { i += 2; while (i + 1 < src.Length && !(src[i] == '*' && src[i + 1] == '/')) i++; i += 2; continue; }
                if (c == '\'')
                {
                    int start = i; i++;
                    while (i < src.Length && src[i] != '\'') { if (src[i] == '\\') i++; i++; }
                    i++;
                    sb.Append(src, start, Math.Min(i, src.Length) - start);
                    continue;
                }
                if (c == '$' || c == '@' || c == '"')
                {
                    int j = i; bool interp = false, verbatim = false;
                    while (j < src.Length && (src[j] == '$' || src[j] == '@')) { if (src[j] == '$') interp = true; else verbatim = true; j++; }
                    if (j >= src.Length || src[j] != '"') { sb.Append(c); i++; continue; }
                    int quotes = 0; while (j + quotes < src.Length && src[j + quotes] == '"') quotes++;
                    bool raw = quotes >= 3;
                    i = raw ? j + quotes : j + 1;
                    sb.Append("\"\"");
                    int depth = 0;
                    while (i < src.Length)
                    {
                        char d = src[i];
                        if (depth > 0)
                        {
                            if (d == '{') depth++;
                            else if (d == '}') { depth--; if (depth == 0) { sb.Append(' '); i++; continue; } }
                            sb.Append(d); i++; continue;
                        }
                        if (interp && d == '{') { if (i + 1 < src.Length && src[i + 1] == '{' && !raw) { i += 2; continue; } depth = 1; sb.Append(' '); i++; continue; }
                        if (raw) { if (d == '"' && src.Substring(i).StartsWith(new string('"', quotes))) { i += quotes; break; } i++; continue; }
                        if (verbatim) { if (d == '"') { if (i + 1 < src.Length && src[i + 1] == '"') { i += 2; continue; } i++; break; } i++; continue; }
                        if (d == '\\') { i += 2; continue; }
                        if (d == '"' || d == '\n') { i++; break; }
                        i++;
                    }
                    continue;
                }
                sb.Append(c); i++;
            }
            return sb.ToString();
        }
    }
}
