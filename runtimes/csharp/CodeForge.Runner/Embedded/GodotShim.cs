// A small, faithful subset of the Godot 4 C# API (namespace Godot), so lessons can be written exactly as they would be
// in a real Godot project and run in the browser. Nothing is drawn: a simulated scene tree calls _Ready, _Process and
// _PhysicsProcess, moves bodies, fires signals and ticks timers. Tests drive it through CodeForge.Sim.GodotSim.
// Names, signatures and default values follow the Godot 4.x C# API; only what the course uses is included.
#nullable enable
using System;
using System.Collections.Generic;
using System.Linq;
using CodeForge.Sim;

namespace Godot
{
    public struct Vector2 : IEquatable<Vector2>
    {
        public float X;
        public float Y;
        public Vector2(float x, float y) { X = x; Y = y; }

        public static Vector2 Zero => new(0, 0);
        public static Vector2 One => new(1, 1);
        public static Vector2 Up => new(0, -1);      // Godot's 2D Y axis points down
        public static Vector2 Down => new(0, 1);
        public static Vector2 Left => new(-1, 0);
        public static Vector2 Right => new(1, 0);

        public readonly float Length() => MathF.Sqrt(X * X + Y * Y);
        public readonly float LengthSquared() => X * X + Y * Y;
        public readonly Vector2 Normalized() { var l = Length(); return l == 0 ? Zero : new Vector2(X / l, Y / l); }
        public readonly float DistanceTo(Vector2 to) => (to - this).Length();
        public readonly float DistanceSquaredTo(Vector2 to) => (to - this).LengthSquared();
        public readonly Vector2 DirectionTo(Vector2 to) => (to - this).Normalized();
        public readonly float Dot(Vector2 with) => X * with.X + Y * with.Y;
        public readonly float Angle() => MathF.Atan2(Y, X);
        public readonly Vector2 Rotated(float angle) { float c = MathF.Cos(angle), s = MathF.Sin(angle); return new Vector2(X * c - Y * s, X * s + Y * c); }
        public readonly Vector2 Abs() => new(MathF.Abs(X), MathF.Abs(Y));
        public readonly Vector2 Lerp(Vector2 to, float weight) => this + (to - this) * weight;
        public readonly Vector2 LimitLength(float length = 1f) { var l = Length(); return l > length && l > 0 ? this * (length / l) : this; }
        public readonly Vector2 MoveToward(Vector2 to, float delta)
        {
            var d = to - this; var l = d.Length();
            return l <= delta || l < 1e-5f ? to : this + d / l * delta;
        }
        public readonly Vector2 Clamp(Vector2 min, Vector2 max) => new(Math.Clamp(X, min.X, max.X), Math.Clamp(Y, min.Y, max.Y));
        public readonly bool IsEqualApprox(Vector2 to) => Mathf.IsEqualApprox(X, to.X) && Mathf.IsEqualApprox(Y, to.Y);
        public static Vector2 FromAngle(float angle) => new(MathF.Cos(angle), MathF.Sin(angle));

        public static Vector2 operator +(Vector2 a, Vector2 b) => new(a.X + b.X, a.Y + b.Y);
        public static Vector2 operator -(Vector2 a, Vector2 b) => new(a.X - b.X, a.Y - b.Y);
        public static Vector2 operator -(Vector2 a) => new(-a.X, -a.Y);
        public static Vector2 operator *(Vector2 a, float s) => new(a.X * s, a.Y * s);
        public static Vector2 operator *(float s, Vector2 a) => new(a.X * s, a.Y * s);
        public static Vector2 operator *(Vector2 a, Vector2 b) => new(a.X * b.X, a.Y * b.Y);
        public static Vector2 operator /(Vector2 a, float s) => new(a.X / s, a.Y / s);
        public static bool operator ==(Vector2 a, Vector2 b) => a.X == b.X && a.Y == b.Y;
        public static bool operator !=(Vector2 a, Vector2 b) => !(a == b);
        public readonly bool Equals(Vector2 o) => this == o;
        public override readonly bool Equals(object? o) => o is Vector2 v && this == v;
        public override readonly int GetHashCode() => HashCode.Combine(X, Y);
        public override readonly string ToString() => $"({X:0.###}, {Y:0.###})";
    }

    public struct Rect2
    {
        public Vector2 Position;
        public Vector2 Size;
        public Rect2(Vector2 position, Vector2 size) { Position = position; Size = size; }
        public Rect2(float x, float y, float width, float height) { Position = new Vector2(x, y); Size = new Vector2(width, height); }
        public readonly Vector2 End => Position + Size;
        public readonly bool HasPoint(Vector2 p) => p.X >= Position.X && p.Y >= Position.Y && p.X < End.X && p.Y < End.Y;
        public readonly bool Intersects(Rect2 b) => Position.X < b.End.X && b.Position.X < End.X && Position.Y < b.End.Y && b.Position.Y < End.Y;
        public override readonly string ToString() => $"[P: {Position}, S: {Size}]";
    }

    public static class Mathf
    {
        public const float Pi = MathF.PI;
        public const float Tau = MathF.PI * 2;
        public static float Clamp(float value, float min, float max) => Math.Clamp(value, min, max);
        public static int Clamp(int value, int min, int max) => Math.Clamp(value, min, max);
        public static double Clamp(double value, double min, double max) => Math.Clamp(value, min, max);
        public static float Lerp(float from, float to, float weight) => from + (to - from) * weight;
        public static float MoveToward(float from, float to, float delta) => MathF.Abs(to - from) <= delta ? to : from + MathF.Sign(to - from) * delta;
        public static float Abs(float s) => MathF.Abs(s);
        public static float Sign(float s) => MathF.Sign(s);
        public static float Min(float a, float b) => MathF.Min(a, b);
        public static float Max(float a, float b) => MathF.Max(a, b);
        public static float Sqrt(float s) => MathF.Sqrt(s);
        public static float Sin(float s) => MathF.Sin(s);
        public static float Cos(float s) => MathF.Cos(s);
        public static float DegToRad(float deg) => deg * Pi / 180f;
        public static float RadToDeg(float rad) => rad * 180f / Pi;
        public static float PosMod(float a, float b) { var r = a % b; return r < 0 ? r + b : r; }
        public static int PosMod(int a, int b) { var r = a % b; return r < 0 ? r + b : r; }
        public static bool IsEqualApprox(float a, float b) => a == b || MathF.Abs(a - b) < 1e-5f * MathF.Max(1, MathF.Max(MathF.Abs(a), MathF.Abs(b)));
        public static int RoundToInt(float s) => (int)MathF.Round(s);
        public static int FloorToInt(float s) => (int)MathF.Floor(s);
        public static float Wrap(float value, float min, float max) { var r = max - min; return r == 0 ? min : min + PosMod(value - min, r); }
    }

    public static class GD
    {
        internal static Random Rng = new(0);
        public static void Print(params object?[] what) => Console.WriteLine(string.Concat(what.Select(w => w?.ToString() ?? "<null>")));
        public static void PrintErr(params object?[] what) => Console.Error.WriteLine(string.Concat(what.Select(w => w?.ToString() ?? "<null>")));
        public static void PushWarning(params object?[] what) => Console.Error.WriteLine("WARNING: " + string.Concat(what));
        public static void Seed(ulong seed) => Rng = new Random((int)(seed & 0x7fffffff));
        public static float Randf() => (float)Rng.NextDouble();
        public static uint Randi() => (uint)Rng.Next();
        public static double RandRange(double from, double to) => from + Rng.NextDouble() * (to - from);
        public static int RandRange(int from, int to) => Rng.Next(from, to + 1);   // inclusive, like Godot
        public static void Randomize() => Rng = new Random();
    }

    [AttributeUsage(AttributeTargets.Field | AttributeTargets.Property)]
    public sealed class ExportAttribute : Attribute { }
    [AttributeUsage(AttributeTargets.Delegate)]
    public sealed class SignalAttribute : Attribute { }
    [AttributeUsage(AttributeTargets.Class)]
    public sealed class GlobalClassAttribute : Attribute { }

    public static class Key { }

    /// <summary>The input map. In the browser the keys are pressed by the lesson's tests (GodotSim.Press).</summary>
    public static class Input
    {
        internal static readonly HashSet<string> Held = new();
        internal static readonly HashSet<string> JustPressed = new();
        internal static readonly HashSet<string> JustReleased = new();
        public static bool IsActionPressed(string action) => Held.Contains(action);
        public static bool IsActionJustPressed(string action) => JustPressed.Contains(action);
        public static bool IsActionJustReleased(string action) => JustReleased.Contains(action);
        public static float GetActionStrength(string action) => Held.Contains(action) ? 1f : 0f;
        public static float GetAxis(string negativeAction, string positiveAction) => GetActionStrength(positiveAction) - GetActionStrength(negativeAction);
        public static Vector2 GetVector(string negativeX, string positiveX, string negativeY, string positiveY)
            => new Vector2(GetAxis(negativeX, positiveX), GetAxis(negativeY, positiveY)).LimitLength(1f);
    }

    public class GodotObject
    {
        public override string ToString() => $"<{GetType().Name}>";
    }

    public class Node : GodotObject
    {
        private readonly List<Node> _children = new();
        private readonly HashSet<string> _groups = new();
        internal bool InTree;
        internal bool Queued;
        internal bool ReadyCalled;
        private string _name = "";

        public string Name { get => _name == "" ? GetType().Name : _name; set => _name = value; }
        public Node? GetParent() => Parent;
        internal Node? Parent;

        public virtual void _Ready() { }
        public virtual void _Process(double delta) { }
        public virtual void _PhysicsProcess(double delta) { }
        public virtual void _EnterTree() { }
        public virtual void _ExitTree() { }

        internal bool ProcessOn = true, PhysicsOn = true;
        public void SetProcess(bool enable) => ProcessOn = enable;
        public void SetPhysicsProcess(bool enable) => PhysicsOn = enable;
        public bool IsProcessing() => ProcessOn;
        public bool IsPhysicsProcessing() => PhysicsOn;

        public event Action? Ready;
        public event Action? TreeExiting;

        public void AddChild(Node node)
        {
            if (node.Parent != null) throw new InvalidOperationException($"Can't add child '{node.Name}' to '{Name}', already has a parent '{node.Parent.Name}'.");
            node.Parent = this;
            _children.Add(node);
            if (InTree) node.EnterTree();
        }
        public void RemoveChild(Node node)
        {
            if (!_children.Remove(node)) return;
            if (node.InTree) node.ExitTree();
            node.Parent = null;
        }
        public int GetChildCount() => _children.Count;
        public Node GetChild(int idx) => _children[idx < 0 ? _children.Count + idx : idx];
        public T GetChild<T>(int idx) where T : Node => (T)GetChild(idx);
        public Godot.Collections.Array<Node> GetChildren() => new(_children);
        public bool IsInsideTree() => InTree;
        public bool IsQueuedForDeletion() => Queued;
        public void QueueFree() { Queued = true; GodotSim.ToFree.Add(this); }
        public SceneTree GetTree() => GodotSim.Tree;
        public Window GetWindow() => GodotSim.Tree.Root;

        public T GetNode<T>(string path) where T : class => GetNodeOrNull<T>(path) ?? throw new InvalidOperationException($"Node not found: \"{path}\" (relative to \"{Name}\").");
        public Node GetNode(string path) => GetNode<Node>(path);
        public T? GetNodeOrNull<T>(string path) where T : class
        {
            Node? cur = this;
            if (path.StartsWith("/root/")) { cur = GodotSim.Tree.Root; path = path.Substring(6); }
            foreach (var part in path.Split('/', StringSplitOptions.RemoveEmptyEntries))
            {
                if (cur == null) return null;
                if (part == ".") continue;
                cur = part == ".." ? cur.Parent : cur._children.FirstOrDefault(c => c.Name == part);
            }
            return cur as T;
        }
        public bool HasNode(string path) => GetNodeOrNull<Node>(path) != null;

        public void AddToGroup(string group) { _groups.Add(group); }
        public void RemoveFromGroup(string group) { _groups.Remove(group); }
        public bool IsInGroup(string group) => _groups.Contains(group);

        internal IEnumerable<Node> Children => _children;
        internal void EnterTree()
        {
            InTree = true;
            _EnterTree();
            foreach (var c in _children.ToList()) c.EnterTree();
            if (!ReadyCalled) { ReadyCalled = true; _Ready(); Ready?.Invoke(); }   // children are ready before their parent
        }
        internal void ExitTree()
        {
            TreeExiting?.Invoke();
            foreach (var c in _children.ToList()) c.ExitTree();
            _ExitTree();
            InTree = false;
        }
    }

    public class CanvasItem : Node
    {
        public bool Visible { get; set; } = true;
        public void Show() => Visible = true;
        public void Hide() => Visible = false;
        public Rect2 GetViewportRect() => new(0, 0, GodotSim.ViewportSize.X, GodotSim.ViewportSize.Y);
    }

    public class Node2D : CanvasItem
    {
        public Vector2 Position { get; set; }
        public float Rotation { get; set; }
        public float RotationDegrees { get => Mathf.RadToDeg(Rotation); set => Rotation = Mathf.DegToRad(value); }
        public Vector2 Scale { get; set; } = Vector2.One;
        public Vector2 GlobalPosition
        {
            get { var p = Position; for (var n = Parent; n != null; n = n.Parent) if (n is Node2D n2) p += n2.Position; return p; }
            set { var parent = Vector2.Zero; for (var n = Parent; n != null; n = n.Parent) if (n is Node2D n2) parent += n2.Position; Position = value - parent; }
        }
        public void Translate(Vector2 offset) => Position += offset;
        public void LookAt(Vector2 point) => Rotation = (point - GlobalPosition).Angle();
    }

    public class Sprite2D : Node2D
    {
        public bool FlipH { get; set; }
        public bool FlipV { get; set; }
        public Vector2 Offset { get; set; }
    }

    public class AnimatedSprite2D : Node2D
    {
        public string Animation { get; set; } = "default";
        public bool FlipH { get; set; }
        public bool IsPlaying() => _playing;
        private bool _playing;
        public void Play(string name = "") { if (name != "") Animation = name; _playing = true; }
        public void Stop() => _playing = false;
    }

    public class Camera2D : Node2D { public Vector2 Zoom { get; set; } = Vector2.One; }

    public class CollisionObject2D : Node2D
    {
        public uint CollisionLayer { get; set; } = 1;
        public uint CollisionMask { get; set; } = 1;
    }

    public class PhysicsBody2D : CollisionObject2D { }

    public class StaticBody2D : PhysicsBody2D { }

    public class CharacterBody2D : PhysicsBody2D
    {
        public Vector2 Velocity { get; set; }
        public Vector2 UpDirection { get; set; } = Vector2.Up;
        private bool _onFloor, _onWall, _onCeiling;

        public bool IsOnFloor() => _onFloor;
        public bool IsOnWall() => _onWall;
        public bool IsOnCeiling() => _onCeiling;
        public Vector2 GetGravity() => GodotSim.Gravity;

        /// <summary>Moves by Velocity × the physics frame's delta and slides along the simulated floor and walls.</summary>
        public bool MoveAndSlide()
        {
            float dt = (float)GodotSim.PhysicsDelta;
            var p = Position + Velocity * dt;
            var v = Velocity;
            _onFloor = _onWall = _onCeiling = false;
            if (GodotSim.FloorY is float floor && p.Y >= floor && v.Y >= 0) { p.Y = floor; v.Y = 0; _onFloor = true; }
            if (GodotSim.Walls is (float left, float right))
            {
                if (p.X < left) { p.X = left; v.X = 0; _onWall = true; }
                if (p.X > right) { p.X = right; v.X = 0; _onWall = true; }
            }
            bool collided = _onFloor || _onWall || p != Position + Velocity * dt;
            Position = p;
            Velocity = v;
            return collided;
        }
    }

    public class RigidBody2D : PhysicsBody2D
    {
        public Vector2 LinearVelocity { get; set; }
        public float Mass { get; set; } = 1f;
        public float GravityScale { get; set; } = 1f;
        public void ApplyCentralImpulse(Vector2 impulse) => LinearVelocity += impulse / Mass;
    }

    public class Area2D : CollisionObject2D
    {
        public delegate void BodyEnteredEventHandler(Node2D body);
        public delegate void BodyExitedEventHandler(Node2D body);
        public delegate void AreaEnteredEventHandler(Area2D area);
        public event BodyEnteredEventHandler? BodyEntered;
        public event BodyExitedEventHandler? BodyExited;
        public event AreaEnteredEventHandler? AreaEntered;
        public bool Monitoring { get; set; } = true;
        internal readonly HashSet<Node2D> Overlapping = new();
        public Godot.Collections.Array<Node2D> GetOverlappingBodies() => new(Overlapping);
        public bool HasOverlappingBodies() => Overlapping.Count > 0;
        internal void RaiseBodyEntered(Node2D body) { if (!Monitoring) return; Overlapping.Add(body); BodyEntered?.Invoke(body); }
        internal void RaiseBodyExited(Node2D body) { if (!Overlapping.Remove(body)) return; BodyExited?.Invoke(body); }
        internal void RaiseAreaEntered(Area2D area) { if (Monitoring) AreaEntered?.Invoke(area); }
    }

    public class CollisionShape2D : Node2D { public bool Disabled { get; set; } }

    public class Timer : Node
    {
        public delegate void TimeoutEventHandler();
        public event TimeoutEventHandler? Timeout;
        public double WaitTime { get; set; } = 1.0;
        public bool OneShot { get; set; }
        public bool Autostart { get; set; }
        public double TimeLeft { get; private set; }
        public bool Paused { get; set; }
        private bool _running;
        public bool IsStopped() => !_running;
        public void Start(double timeSec = -1) { if (timeSec > 0) WaitTime = timeSec; TimeLeft = WaitTime; _running = true; }
        public void Stop() { _running = false; TimeLeft = 0; }
        public override void _Ready() { if (Autostart) Start(); }
        internal void Advance(double delta)
        {
            if (!_running || Paused) return;
            TimeLeft -= delta;
            while (_running && TimeLeft <= 1e-9)
            {
                if (OneShot) { _running = false; TimeLeft = 0; } else TimeLeft += WaitTime;
                Timeout?.Invoke();
            }
        }
    }

    public class Control : CanvasItem
    {
        public Vector2 Position { get; set; }
        public Vector2 Size { get; set; }
    }
    public class Label : Control { public string Text { get; set; } = ""; }
    public class Button : Control
    {
        public string Text { get; set; } = "";
        public bool Disabled { get; set; }
        public event Action? Pressed;
        internal void RaisePressed() { if (!Disabled) Pressed?.Invoke(); }
    }
    public class ProgressBar : Control
    {
        public double MinValue { get; set; } = 0;
        public double MaxValue { get; set; } = 100;
        private double _value;
        public double Value { get => _value; set => _value = Math.Clamp(value, MinValue, MaxValue); }
    }
    public class CanvasLayer : Node { }
    public class Window : Node { }

    public class SceneTree : GodotObject
    {
        public Window Root { get; internal set; } = new Window { Name = "root" };
        public bool Paused { get; set; }
        public Node? CurrentScene { get; internal set; }
        internal int Reloads;
        public void ReloadCurrentScene() => Reloads++;
        public Godot.Collections.Array<Node> GetNodesInGroup(string group)
            => new(GodotSim.All(Root).Where(n => n.IsInGroup(group) && !n.IsQueuedForDeletion()));
        public void Quit() => Quitting = true;
        internal bool Quitting;
    }

    public class Resource : GodotObject { }

    /// <summary>A saved scene. In the browser the lesson's tests make one with GodotSim.Scene(() => new Coin()).</summary>
    public class PackedScene : Resource
    {
        internal Func<Node>? Factory;
        public T Instantiate<T>() where T : class => Instantiate() as T ?? throw new InvalidCastException($"The scene's root node is not a {typeof(T).Name}.");
        public Node Instantiate() => Factory?.Invoke() ?? throw new InvalidOperationException("This PackedScene is empty: assign a scene in the Inspector.");
    }

    public static class ResourceLoader { }
}

namespace CodeForge.Sim
{
    using Godot;

    /// <summary>The simulated engine loop, used by lessons' tests (and the CodeForge.Sim.GodotSim facade).</summary>
    public static class GodotSim
    {
        public static SceneTree Tree = new();
        internal static readonly List<Node> ToFree = new();
        public static double PhysicsDelta = 1.0 / 60.0;
        public static Vector2 Gravity = new(0, 980);
        public static float? FloorY;
        public static (float Left, float Right)? Walls;
        public static Vector2 ViewportSize = new(1152, 648);

        /// <summary>Starts a fresh scene with the given root node: clears input, the tree and the world settings.</summary>
        public static T Start<T>(T scene) where T : Node
        {
            Tree = new SceneTree();
            ToFree.Clear();
            Input.Held.Clear(); Input.JustPressed.Clear(); Input.JustReleased.Clear();
            PhysicsDelta = 1.0 / 60.0; Gravity = new Vector2(0, 980); FloorY = null; Walls = null; ViewportSize = new Vector2(1152, 648);
            GD.Rng = new Random(0);
            Tree.CurrentScene = scene;
            Tree.Root.AddChild(scene);
            Tree.Root.InTree = true;
            scene.EnterTree();
            return scene;
        }

        public static IEnumerable<Node> All(Node from)
        {
            yield return from;
            foreach (var c in from.Children.ToList()) foreach (var d in All(c)) yield return d;
        }

        public static void Press(string action) { if (Input.Held.Add(action)) Input.JustPressed.Add(action); }
        public static void Release(string action) { if (Input.Held.Remove(action)) Input.JustReleased.Add(action); }
        public static void ReleaseAll() { foreach (var a in Input.Held.ToList()) Release(a); }

        /// <summary>One engine frame: physics step, then process step, timers, then queued nodes are freed.</summary>
        public static void Frame(double delta = 1.0 / 60.0)
        {
            PhysicsDelta = delta;
            foreach (var n in All(Tree.Root).Where(n => n.InTree && !n.Queued && n.PhysicsOn).ToList()) if (!n.Queued) n._PhysicsProcess(delta);
            foreach (var n in All(Tree.Root).Where(n => n.InTree && !n.Queued && n.ProcessOn).ToList()) if (!n.Queued) n._Process(delta);
            foreach (var t in All(Tree.Root).OfType<Timer>().Where(t => t.InTree && !t.Queued).ToList()) t.Advance(delta);
            Input.JustPressed.Clear(); Input.JustReleased.Clear();
            FreeQueued();
        }
        public static void Frames(int count, double delta = 1.0 / 60.0) { for (int i = 0; i < count; i++) Frame(delta); }

        public static void FreeQueued()
        {
            foreach (var n in ToFree.ToList()) n.Parent?.RemoveChild(n);
            ToFree.Clear();
        }

        /// <summary>Reports that a body started overlapping an area, as Godot's physics would.</summary>
        public static void Touch(Area2D area, Node2D body) => area.RaiseBodyEntered(body);
        public static void Untouch(Area2D area, Node2D body) => area.RaiseBodyExited(body);
        public static void TouchArea(Area2D area, Area2D other) => area.RaiseAreaEntered(other);
        public static void Click(Button button) => button.RaisePressed();
        public static PackedScene Scene(Func<Node> factory) => new() { Factory = factory };
        public static int Reloads => Tree.Reloads;
    }
}

namespace Godot.Collections
{
    public class Array<T> : List<T>
    {
        public Array() { }
        public Array(IEnumerable<T> items) : base(items) { }
    }
    public class Dictionary<TKey, TValue> : System.Collections.Generic.Dictionary<TKey, TValue> where TKey : notnull { }
}
