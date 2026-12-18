using System.Runtime.InteropServices.JavaScript;

namespace CodeForge.Runner;

/// <summary>Entry points called from the JavaScript Web Worker.</summary>
public static partial class Exports
{
    [JSExport]
    public static Task<string> Warmup() => Engine.Warmup();

    [JSExport]
    public static Task<string> Execute(string requestJson) => Engine.Execute(requestJson);
}
