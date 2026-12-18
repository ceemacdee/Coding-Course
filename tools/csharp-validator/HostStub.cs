namespace CodeForge.Runner;

// The browser build implements these in JavaScript; natively the validator supplies delegates instead.
internal static class Host
{
    internal static void Write(string text, bool isError) => (isError ? Console.Error : Console.Out).Write(text);
    internal static string? ReadLine() => null;
}
