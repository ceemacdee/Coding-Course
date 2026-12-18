using System.Runtime.InteropServices.JavaScript;

namespace CodeForge.Runner;

/// <summary>Functions implemented in JavaScript (the Web Worker) that .NET calls into.</summary>
internal static partial class Host
{
    [JSImport("write", "cf-host")]
    internal static partial void Write(string text, bool isError);

    /// <summary>Blocks until the learner types a line (or returns null at end of input).</summary>
    [JSImport("readLine", "cf-host")]
    internal static partial string? ReadLine();
}
