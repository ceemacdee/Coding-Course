using System.Text.Json;
using CodeForge.Runner;

// Reads a JSON array of jobs on stdin: [{ "id", "mode", "files", "tests", "stdin" }]
// and writes a JSON array of results to stdout. Used by tools/validate.mjs.
var input = Console.In.ReadToEnd();
var jobs = JsonSerializer.Deserialize<List<Job>>(input, Engine.JsonOpts) ?? [];
var realOut = Console.Out;
var results = new List<object>();
var captured = new System.Text.StringBuilder();
Engine.NativeWrite = (t, _) => captured.Append(t);
Engine.NativeReadLine = () => null;
foreach (var job in jobs)
{
    captured.Clear();
    Result r;
    var task = Engine.ExecuteAsync(new Request { Mode = job.Mode, Files = job.Files, Tests = job.Tests, Stdin = job.Stdin ?? "" });
    if (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(20))) != task)
    {
        results.Add(new { job.Id, timeout = true });
        continue;
    }
    r = await task;
    Console.SetOut(realOut);
    results.Add(new { job.Id, result = r, output = captured.ToString() });
}
Console.SetOut(realOut);
Console.Out.Write(JsonSerializer.Serialize(results, Engine.JsonOpts));

class Job
{
    public string Id { get; set; } = "";
    public string Mode { get; set; } = "test";
    public List<SourceFile> Files { get; set; } = [];
    public string? Tests { get; set; }
    public string? Stdin { get; set; }
}
