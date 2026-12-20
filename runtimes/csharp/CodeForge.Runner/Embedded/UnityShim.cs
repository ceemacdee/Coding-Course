// A small, faithful subset of the Unity 6 scripting API (namespace UnityEngine), so lessons can be written exactly as
// they would be in a real Unity project and run in the browser. Nothing is rendered: a simulated scene calls Awake,
// Start, Update, FixedUpdate and LateUpdate, integrates rigidbodies, detects overlaps between sphere and box colliders
// (sending OnTriggerEnter / OnCollisionEnter), runs coroutines and answers raycasts. Tests drive it through
// CodeForge.Sim.UnitySim. Names and signatures follow the Unity 6 API; only what the course uses is included.
#nullable enable
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using CodeForge.Sim;

namespace UnityEngine
{
    public struct Vector3 : IEquatable<Vector3>
    {
        public float x, y, z;
        public Vector3(float x, float y, float z) { this.x = x; this.y = y; this.z = z; }
        public Vector3(float x, float y) { this.x = x; this.y = y; z = 0; }

        public static Vector3 zero => new(0, 0, 0);
        public static Vector3 one => new(1, 1, 1);
        public static Vector3 up => new(0, 1, 0);
        public static Vector3 down => new(0, -1, 0);
        public static Vector3 left => new(-1, 0, 0);
        public static Vector3 right => new(1, 0, 0);
        public static Vector3 forward => new(0, 0, 1);
        public static Vector3 back => new(0, 0, -1);

        public readonly float magnitude => MathF.Sqrt(x * x + y * y + z * z);
        public readonly float sqrMagnitude => x * x + y * y + z * z;
        public readonly Vector3 normalized { get { var m = magnitude; return m > 1e-5f ? this / m : zero; } }
        public void Normalize() => this = normalized;

        public static float Distance(Vector3 a, Vector3 b) => (a - b).magnitude;
        public static float Dot(Vector3 a, Vector3 b) => a.x * b.x + a.y * b.y + a.z * b.z;
        public static Vector3 Cross(Vector3 a, Vector3 b) => new(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
        public static Vector3 Lerp(Vector3 a, Vector3 b, float t) { t = Mathf.Clamp01(t); return a + (b - a) * t; }
        public static Vector3 LerpUnclamped(Vector3 a, Vector3 b, float t) => a + (b - a) * t;
        public static Vector3 MoveTowards(Vector3 current, Vector3 target, float maxDistanceDelta)
        {
            var d = target - current; var m = d.magnitude;
            return m <= maxDistanceDelta || m == 0 ? target : current + d / m * maxDistanceDelta;
        }
        public static Vector3 ClampMagnitude(Vector3 v, float maxLength) => v.sqrMagnitude > maxLength * maxLength ? v.normalized * maxLength : v;
        public static Vector3 Scale(Vector3 a, Vector3 b) => new(a.x * b.x, a.y * b.y, a.z * b.z);
        public static Vector3 ProjectOnPlane(Vector3 v, Vector3 n) { var m = n.sqrMagnitude; return m < 1e-12f ? v : v - n * (Dot(v, n) / m); }
        public static Vector3 Reflect(Vector3 dir, Vector3 n) => dir - 2f * Dot(dir, n) * n;
        public static float Angle(Vector3 from, Vector3 to)
        {
            var d = MathF.Sqrt(from.sqrMagnitude * to.sqrMagnitude);
            return d < 1e-15f ? 0 : MathF.Acos(Math.Clamp(Dot(from, to) / d, -1f, 1f)) * Mathf.Rad2Deg;
        }
        public static Vector3 Max(Vector3 a, Vector3 b) => new(MathF.Max(a.x, b.x), MathF.Max(a.y, b.y), MathF.Max(a.z, b.z));
        public static Vector3 Min(Vector3 a, Vector3 b) => new(MathF.Min(a.x, b.x), MathF.Min(a.y, b.y), MathF.Min(a.z, b.z));

        public static Vector3 operator +(Vector3 a, Vector3 b) => new(a.x + b.x, a.y + b.y, a.z + b.z);
        public static Vector3 operator -(Vector3 a, Vector3 b) => new(a.x - b.x, a.y - b.y, a.z - b.z);
        public static Vector3 operator -(Vector3 a) => new(-a.x, -a.y, -a.z);
        public static Vector3 operator *(Vector3 a, float d) => new(a.x * d, a.y * d, a.z * d);
        public static Vector3 operator *(float d, Vector3 a) => new(a.x * d, a.y * d, a.z * d);
        public static Vector3 operator /(Vector3 a, float d) => new(a.x / d, a.y / d, a.z / d);
        // Like Unity: == is "approximately equal" (within 1e-5).
        public static bool operator ==(Vector3 a, Vector3 b) => (a - b).sqrMagnitude < 9.99999944e-11f;
        public static bool operator !=(Vector3 a, Vector3 b) => !(a == b);
        public static implicit operator Vector3(Vector2 v) => new(v.x, v.y, 0);
        public readonly bool Equals(Vector3 o) => x == o.x && y == o.y && z == o.z;
        public override readonly bool Equals(object? o) => o is Vector3 v && Equals(v);
        public override readonly int GetHashCode() => HashCode.Combine(x, y, z);
        public override readonly string ToString() => $"({x:0.00}, {y:0.00}, {z:0.00})";
    }

    public struct Vector2 : IEquatable<Vector2>
    {
        public float x, y;
        public Vector2(float x, float y) { this.x = x; this.y = y; }
        public static Vector2 zero => new(0, 0);
        public static Vector2 one => new(1, 1);
        public static Vector2 up => new(0, 1);
        public static Vector2 right => new(1, 0);
        public readonly float magnitude => MathF.Sqrt(x * x + y * y);
        public readonly float sqrMagnitude => x * x + y * y;
        public readonly Vector2 normalized { get { var m = magnitude; return m > 1e-5f ? this / m : zero; } }
        public static float Distance(Vector2 a, Vector2 b) => (a - b).magnitude;
        public static Vector2 operator +(Vector2 a, Vector2 b) => new(a.x + b.x, a.y + b.y);
        public static Vector2 operator -(Vector2 a, Vector2 b) => new(a.x - b.x, a.y - b.y);
        public static Vector2 operator *(Vector2 a, float d) => new(a.x * d, a.y * d);
        public static Vector2 operator *(float d, Vector2 a) => new(a.x * d, a.y * d);
        public static Vector2 operator /(Vector2 a, float d) => new(a.x / d, a.y / d);
        public static bool operator ==(Vector2 a, Vector2 b) => (a - b).sqrMagnitude < 9.99999944e-11f;
        public static bool operator !=(Vector2 a, Vector2 b) => !(a == b);
        public static implicit operator Vector2(Vector3 v) => new(v.x, v.y);
        public readonly bool Equals(Vector2 o) => x == o.x && y == o.y;
        public override readonly bool Equals(object? o) => o is Vector2 v && Equals(v);
        public override readonly int GetHashCode() => HashCode.Combine(x, y);
        public override readonly string ToString() => $"({x:0.00}, {y:0.00})";
    }

    public struct Quaternion
    {
        public float x, y, z, w;
        public Quaternion(float x, float y, float z, float w) { this.x = x; this.y = y; this.z = z; this.w = w; }
        public static Quaternion identity => new(0, 0, 0, 1);

        public static Quaternion AngleAxis(float angle, Vector3 axis)
        {
            axis = axis.normalized;
            float h = angle * Mathf.Deg2Rad * 0.5f, s = MathF.Sin(h);
            return new Quaternion(axis.x * s, axis.y * s, axis.z * s, MathF.Cos(h));
        }
        // Unity applies the rotations around Z, then X, then Y.
        public static Quaternion Euler(float x, float y, float z) => AngleAxis(y, Vector3.up) * AngleAxis(x, Vector3.right) * AngleAxis(z, Vector3.forward);
        public static Quaternion Euler(Vector3 e) => Euler(e.x, e.y, e.z);

        public static Quaternion LookRotation(Vector3 forward) => LookRotation(forward, Vector3.up);
        public static Quaternion LookRotation(Vector3 forward, Vector3 upwards)
        {
            var f = forward.normalized;
            if (f.sqrMagnitude < 1e-10f) return identity;
            var r = Vector3.Cross(upwards, f);
            if (r.sqrMagnitude < 1e-10f) r = Vector3.Cross(Vector3.forward, f);   // looking straight up or down
            r = r.normalized;
            var u = Vector3.Cross(f, r);
            float m00 = r.x, m01 = u.x, m02 = f.x, m10 = r.y, m11 = u.y, m12 = f.y, m20 = r.z, m21 = u.z, m22 = f.z;
            float tr = m00 + m11 + m22;
            Quaternion q;
            if (tr > 0) { float s = MathF.Sqrt(tr + 1) * 2; q = new((m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25f * s); }
            else if (m00 > m11 && m00 > m22) { float s = MathF.Sqrt(1 + m00 - m11 - m22) * 2; q = new(0.25f * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s); }
            else if (m11 > m22) { float s = MathF.Sqrt(1 + m11 - m00 - m22) * 2; q = new((m01 + m10) / s, 0.25f * s, (m12 + m21) / s, (m02 - m20) / s); }
            else { float s = MathF.Sqrt(1 + m22 - m00 - m11) * 2; q = new((m02 + m20) / s, (m12 + m21) / s, 0.25f * s, (m10 - m01) / s); }
            return q.Normalized();
        }

        internal readonly Quaternion Normalized() { var m = MathF.Sqrt(x * x + y * y + z * z + w * w); return m == 0 ? identity : new(x / m, y / m, z / m, w / m); }
        public static float Dot(Quaternion a, Quaternion b) => a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
        public static float Angle(Quaternion a, Quaternion b) { var d = MathF.Min(MathF.Abs(Dot(a, b)), 1f); return d > 0.999999f ? 0 : MathF.Acos(d) * 2f * Mathf.Rad2Deg; }
        public static Quaternion Inverse(Quaternion q) => new(-q.x, -q.y, -q.z, q.w);
        public static Quaternion Slerp(Quaternion a, Quaternion b, float t)
        {
            t = Mathf.Clamp01(t);
            float d = Dot(a, b);
            if (d < 0) { b = new(-b.x, -b.y, -b.z, -b.w); d = -d; }
            if (d > 0.9995f) return new Quaternion(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, a.w + (b.w - a.w) * t).Normalized();
            float th = MathF.Acos(d), s = MathF.Sin(th), wa = MathF.Sin((1 - t) * th) / s, wb = MathF.Sin(t * th) / s;
            return new(a.x * wa + b.x * wb, a.y * wa + b.y * wb, a.z * wa + b.z * wb, a.w * wa + b.w * wb);
        }
        public static Quaternion RotateTowards(Quaternion from, Quaternion to, float maxDegreesDelta)
        {
            float angle = Angle(from, to);
            return angle == 0 ? to : Slerp(from, to, MathF.Min(1f, maxDegreesDelta / angle));
        }

        public readonly Vector3 eulerAngles
        {
            get
            {
                // Inverse of Euler(): Y-X-Z order, angles in [0, 360).
                float sinX = 2 * (w * x - y * z);
                float ex = MathF.Abs(sinX) >= 1 ? MathF.CopySign(MathF.PI / 2, sinX) : MathF.Asin(sinX);
                float ey = MathF.Atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y));
                float ez = MathF.Atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z));
                static float Wrap(float r) { var d = r * Mathf.Rad2Deg % 360f; if (d < 0) d += 360f; return MathF.Abs(d - 360f) < 1e-3f ? 0 : d; }
                return new Vector3(Wrap(ex), Wrap(ey), Wrap(ez));
            }
        }

        public static Quaternion operator *(Quaternion a, Quaternion b) => new(
            a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
            a.w * b.y + a.y * b.w + a.z * b.x - a.x * b.z,
            a.w * b.z + a.z * b.w + a.x * b.y - a.y * b.x,
            a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z);
        public static Vector3 operator *(Quaternion q, Vector3 v)
        {
            var u = new Vector3(q.x, q.y, q.z);
            var t = 2f * Vector3.Cross(u, v);
            return v + q.w * t + Vector3.Cross(u, t);
        }
        public override readonly string ToString() => $"({x:0.00000}, {y:0.00000}, {z:0.00000}, {w:0.00000})";
    }

    public struct Color
    {
        public float r, g, b, a;
        public Color(float r, float g, float b, float a = 1) { this.r = r; this.g = g; this.b = b; this.a = a; }
        public static Color white => new(1, 1, 1); public static Color black => new(0, 0, 0);
        public static Color red => new(1, 0, 0); public static Color green => new(0, 1, 0); public static Color blue => new(0, 0, 1);
        public static Color yellow => new(1, 0.92156863f, 0.015686275f);
        public static Color Lerp(Color a, Color b, float t) { t = Mathf.Clamp01(t); return new(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, a.a + (b.a - a.a) * t); }
        public override readonly string ToString() => $"RGBA({r:0.000}, {g:0.000}, {b:0.000}, {a:0.000})";
    }

    public struct Ray
    {
        public Vector3 origin;
        private Vector3 _direction;
        public Ray(Vector3 origin, Vector3 direction) { this.origin = origin; _direction = direction.normalized; }
        public Vector3 direction { readonly get => _direction; set => _direction = value.normalized; }
        public readonly Vector3 GetPoint(float distance) => origin + _direction * distance;
    }

    public struct RaycastHit
    {
        public Vector3 point { get; internal set; }
        public Vector3 normal { get; internal set; }
        public float distance { get; internal set; }
        public Collider collider { get; internal set; }
        public readonly Transform transform => collider.transform;
        public readonly Rigidbody? rigidbody => collider.attachedRigidbody;
    }

    public struct Bounds
    {
        public Vector3 center, extents;
        public Bounds(Vector3 center, Vector3 size) { this.center = center; extents = size * 0.5f; }
        public readonly Vector3 size => extents * 2;
        public readonly Vector3 min => center - extents;
        public readonly Vector3 max => center + extents;
        public readonly bool Contains(Vector3 p) => p.x >= min.x && p.x <= max.x && p.y >= min.y && p.y <= max.y && p.z >= min.z && p.z <= max.z;
        public readonly bool Intersects(Bounds b) => min.x <= b.max.x && max.x >= b.min.x && min.y <= b.max.y && max.y >= b.min.y && min.z <= b.max.z && max.z >= b.min.z;
    }

    public static class Mathf
    {
        public const float PI = MathF.PI;
        public const float Deg2Rad = MathF.PI / 180f;
        public const float Rad2Deg = 180f / MathF.PI;
        public const float Infinity = float.PositiveInfinity;
        public const float Epsilon = float.Epsilon;
        public static float Clamp(float value, float min, float max) => value < min ? min : value > max ? max : value;
        public static int Clamp(int value, int min, int max) => value < min ? min : value > max ? max : value;
        public static float Clamp01(float value) => Clamp(value, 0, 1);
        public static float Lerp(float a, float b, float t) => a + (b - a) * Clamp01(t);
        public static float LerpUnclamped(float a, float b, float t) => a + (b - a) * t;
        public static float InverseLerp(float a, float b, float v) => a == b ? 0 : Clamp01((v - a) / (b - a));
        public static float MoveTowards(float current, float target, float maxDelta) => MathF.Abs(target - current) <= maxDelta ? target : current + MathF.Sign(target - current) * maxDelta;
        public static float SmoothStep(float from, float to, float t) { t = Clamp01(t); t = -2f * t * t * t + 3f * t * t; return to * t + from * (1f - t); }
        public static float Abs(float f) => MathF.Abs(f);
        public static int Abs(int v) => Math.Abs(v);
        public static float Sign(float f) => f >= 0 ? 1f : -1f;   // Unity: Sign(0) is 1
        public static float Min(float a, float b) => a < b ? a : b;
        public static float Max(float a, float b) => a > b ? a : b;
        public static int Min(int a, int b) => a < b ? a : b;
        public static int Max(int a, int b) => a > b ? a : b;
        public static float Sqrt(float f) => MathF.Sqrt(f);
        public static float Pow(float f, float p) => MathF.Pow(f, p);
        public static float Sin(float f) => MathF.Sin(f);
        public static float Cos(float f) => MathF.Cos(f);
        public static float Atan2(float y, float x) => MathF.Atan2(y, x);
        public static float Floor(float f) => MathF.Floor(f);
        public static float Ceil(float f) => MathF.Ceiling(f);
        public static float Round(float f) => MathF.Round(f, MidpointRounding.ToEven);
        public static int RoundToInt(float f) => (int)MathF.Round(f, MidpointRounding.ToEven);
        public static int FloorToInt(float f) => (int)MathF.Floor(f);
        public static int CeilToInt(float f) => (int)MathF.Ceiling(f);
        public static float Repeat(float t, float length) => Clamp(t - MathF.Floor(t / length) * length, 0, length);
        public static float PingPong(float t, float length) { t = Repeat(t, length * 2f); return length - MathF.Abs(t - length); }
        public static bool Approximately(float a, float b) => MathF.Abs(b - a) < MathF.Max(1E-06f * MathF.Max(MathF.Abs(a), MathF.Abs(b)), float.Epsilon * 8f);
        public static float DeltaAngle(float current, float target) { var d = Repeat(target - current, 360f); return d > 180f ? d - 360f : d; }
    }

    public static class Random
    {
        internal static System.Random Rng = new(0);
        public static void InitState(int seed) => Rng = new System.Random(seed);
        public static int Range(int minInclusive, int maxExclusive) => maxExclusive <= minInclusive ? minInclusive : Rng.Next(minInclusive, maxExclusive);
        public static float Range(float minInclusive, float maxInclusive) => minInclusive + (float)Rng.NextDouble() * (maxInclusive - minInclusive);
        public static float value => (float)Rng.NextDouble();
        public static Vector2 insideUnitCircle { get { while (true) { var v = new Vector2(Range(-1f, 1f), Range(-1f, 1f)); if (v.sqrMagnitude <= 1) return v; } } }
        public static Vector3 insideUnitSphere { get { while (true) { var v = new Vector3(Range(-1f, 1f), Range(-1f, 1f), Range(-1f, 1f)); if (v.sqrMagnitude <= 1) return v; } } }
        public static Vector3 onUnitSphere { get { while (true) { var v = insideUnitSphere; if (v.sqrMagnitude > 1e-4f) return v.normalized; } } }
    }

    public static class Time
    {
        public static float deltaTime { get; internal set; } = 0.02f;
        public static float fixedDeltaTime { get; set; } = 0.02f;
        public static float time { get; internal set; }
        public static float timeScale { get; set; } = 1f;
        public static int frameCount { get; internal set; }
    }

    public static class Debug
    {
        public static void Log(object? message) => Console.WriteLine(message?.ToString() ?? "Null");
        public static void LogWarning(object? message) => Console.WriteLine("Warning: " + (message?.ToString() ?? "Null"));
        public static void LogError(object? message) => Console.Error.WriteLine(message?.ToString() ?? "Null");
        public static void DrawRay(Vector3 start, Vector3 dir) { }
        public static void DrawLine(Vector3 start, Vector3 end) { }
    }

    public enum KeyCode
    {
        None = 0, Backspace = 8, Tab = 9, Return = 13, Escape = 27, Space = 32,
        Alpha0 = 48, Alpha1, Alpha2, Alpha3, Alpha4, Alpha5, Alpha6, Alpha7, Alpha8, Alpha9,
        A = 97, B, C, D, E, F, G, H, I, J, K, L, M, N, O, P, Q, R, S, T, U, V, W, X, Y, Z,
        UpArrow = 273, DownArrow = 274, RightArrow = 275, LeftArrow = 276,
        RightShift = 303, LeftShift = 304, RightControl = 305, LeftControl = 306,
        Mouse0 = 323, Mouse1 = 324, Mouse2 = 325,
    }

    /// <summary>The classic Input Manager. In the browser the keys are pressed by the lesson's tests (UnitySim).</summary>
    public static class Input
    {
        internal static readonly HashSet<KeyCode> Held = new(), Down = new(), Up = new();
        internal static readonly Dictionary<string, float> Axes = new();
        internal static readonly HashSet<string> Buttons = new(), ButtonsDown = new();
        public static Vector3 mousePosition { get; internal set; }
        public static bool GetKey(KeyCode key) => Held.Contains(key);
        public static bool GetKeyDown(KeyCode key) => Down.Contains(key);
        public static bool GetKeyUp(KeyCode key) => Up.Contains(key);
        public static bool GetMouseButton(int button) => Held.Contains(KeyCode.Mouse0 + button);
        public static bool GetMouseButtonDown(int button) => Down.Contains(KeyCode.Mouse0 + button);
        public static bool GetButton(string name) => Buttons.Contains(name) || Held.Contains(ButtonKey(name));
        public static bool GetButtonDown(string name) => ButtonsDown.Contains(name) || Down.Contains(ButtonKey(name));
        static KeyCode ButtonKey(string name) => name switch { "Jump" => KeyCode.Space, "Fire1" => KeyCode.Mouse0, "Submit" => KeyCode.Return, "Cancel" => KeyCode.Escape, _ => KeyCode.None };
        public static float GetAxisRaw(string axisName)
        {
            if (Axes.TryGetValue(axisName, out var v)) return MathF.Sign(v) * (MathF.Abs(v) > 0 ? 1 : 0);
            float Key(KeyCode pos, KeyCode pos2, KeyCode neg, KeyCode neg2) => (Held.Contains(pos) || Held.Contains(pos2) ? 1 : 0) - (Held.Contains(neg) || Held.Contains(neg2) ? 1 : 0);
            return axisName switch
            {
                "Horizontal" => Key(KeyCode.D, KeyCode.RightArrow, KeyCode.A, KeyCode.LeftArrow),
                "Vertical" => Key(KeyCode.W, KeyCode.UpArrow, KeyCode.S, KeyCode.DownArrow),
                _ => throw new ArgumentException($"Input Axis {axisName} is not setup.\n To change the input settings use: Edit -> Settings -> Input"),
            };
        }
        // The simulated axes have no smoothing: GetAxis returns the same value as GetAxisRaw unless a test sets an analog value.
        public static float GetAxis(string axisName) => Axes.TryGetValue(axisName, out var v) ? v : GetAxisRaw(axisName);
    }

    public enum Space { World, Self }
    public enum ForceMode { Force = 0, Acceleration = 5, Impulse = 1, VelocityChange = 2 }
    public enum PrimitiveType { Sphere, Capsule, Cylinder, Cube, Plane, Quad }

    [AttributeUsage(AttributeTargets.Field)] public sealed class SerializeField : Attribute { }
    [AttributeUsage(AttributeTargets.Field)] public sealed class HideInInspector : Attribute { }
    [AttributeUsage(AttributeTargets.Field)] public sealed class HeaderAttribute : Attribute { public HeaderAttribute(string header) { } }
    [AttributeUsage(AttributeTargets.Field)] public sealed class TooltipAttribute : Attribute { public TooltipAttribute(string tooltip) { } }
    [AttributeUsage(AttributeTargets.Field)] public sealed class RangeAttribute : Attribute { public RangeAttribute(float min, float max) { } }
    [AttributeUsage(AttributeTargets.Field)] public sealed class MinAttribute : Attribute { public MinAttribute(float min) { } }
    [AttributeUsage(AttributeTargets.Class, AllowMultiple = true)] public sealed class RequireComponent : Attribute { public RequireComponent(Type type) { Type = type; } public Type Type { get; } }
    [AttributeUsage(AttributeTargets.Class)] public sealed class DisallowMultipleComponent : Attribute { }
    [AttributeUsage(AttributeTargets.Class)] public sealed class CreateAssetMenuAttribute : Attribute { public string fileName { get; set; } = ""; public string menuName { get; set; } = ""; public int order { get; set; } }

    public class Object
    {
        private string _name = "";
        public string name { get => _name; set => _name = value ?? ""; }
        internal bool Destroyed;
        public override string ToString() => $"{name} ({GetType().FullName})";

        // Like Unity: a destroyed object compares equal to null.
        public static bool operator ==(Object? a, Object? b)
        {
            bool aNull = a is null || a.Destroyed, bNull = b is null || b.Destroyed;
            if (aNull || bNull) return aNull && bNull;
            return ReferenceEquals(a, b);
        }
        public static bool operator !=(Object? a, Object? b) => !(a == b);
        public static implicit operator bool(Object? o) => o is not null && !o.Destroyed;
        public override bool Equals(object? o) => o is Object other ? this == other : o is null && Destroyed;
        public override int GetHashCode() => base.GetHashCode();

        public static void Destroy(Object obj, float t = 0f) { if (obj is not null) UnitySim.Scene.ScheduleDestroy(obj, t); }
        public static void DontDestroyOnLoad(Object target) { }

        public static T Instantiate<T>(T original) where T : Object => UnitySim.Scene.Clone(original, null, null);
        public static T Instantiate<T>(T original, Vector3 position, Quaternion rotation) where T : Object => UnitySim.Scene.Clone(original, position, rotation);
        public static T Instantiate<T>(T original, Transform parent) where T : Object => UnitySim.Scene.Clone(original, parent.position, null);

        public static T? FindFirstObjectByType<T>() where T : Object => UnitySim.Scene.Components().OfType<T>().FirstOrDefault();
        public static T[] FindObjectsByType<T>(FindObjectsSortMode sortMode) where T : Object => UnitySim.Scene.Components().OfType<T>().ToArray();
    }
    public enum FindObjectsSortMode { None, InstanceID }

    public sealed class GameObject : Object
    {
        internal readonly List<Component> components = new();
        internal bool InScene;
        public string tag { get; set; } = "Untagged";
        public bool activeSelf { get; private set; } = true;
        public bool activeInHierarchy => activeSelf && InScene && !Destroyed;
        public int layer { get; set; }
        public Transform transform { get; }
        public GameObject gameObject => this;

        public GameObject() : this("New Game Object") { }
        public GameObject(string name) : this(name, true) { }
        public GameObject(string name, params Type[] components) : this(name, true) { foreach (var t in components) AddComponent(t); }
        internal GameObject(string name, bool inScene)
        {
            this.name = name;
            transform = new Transform();
            transform.Attach(this);
            components.Add(transform);
            InScene = inScene && !UnitySim.CreatingPrefab;
            if (InScene) UnitySim.Scene.Register(this);
        }

        public static GameObject CreatePrimitive(PrimitiveType type)
        {
            var go = new GameObject(type.ToString());
            go.AddComponent<MeshRenderer>();
            if (type == PrimitiveType.Sphere) go.AddComponent<SphereCollider>();
            else if (type == PrimitiveType.Capsule) go.AddComponent<CapsuleCollider>();
            else go.AddComponent<BoxCollider>();
            return go;
        }

        public T AddComponent<T>() where T : Component => (T)AddComponent(typeof(T));
        public Component AddComponent(Type type)
        {
            foreach (RequireComponent req in type.GetCustomAttributes(typeof(RequireComponent), true))
                if (GetComponent(req.Type) == null) AddComponent(req.Type);
            var c = (Component)Activator.CreateInstance(type, nonPublic: true)!;
            c.Attach(this);
            components.Add(c);
            if (InScene && activeSelf) UnitySim.Scene.Awake(c);
            return c;
        }
        public T? GetComponent<T>() => components.Where(c => !c.Destroyed).OfType<T>().FirstOrDefault();
        public Component? GetComponent(Type type) => components.FirstOrDefault(c => !c.Destroyed && type.IsInstanceOfType(c));
        public bool TryGetComponent<T>(out T component) { component = GetComponent<T>()!; return component != null; }
        public T[] GetComponents<T>() => components.Where(c => !c.Destroyed).OfType<T>().ToArray();
        public bool CompareTag(string tag) => this.tag == tag;
        public void SetActive(bool value) { activeSelf = value; if (value && InScene) foreach (var c in components.ToList()) UnitySim.Scene.Awake(c); }
        public void SendMessage(string methodName, object? value = null) => UnitySim.Scene.Send(this, methodName, value == null ? [] : [value]);

        public static GameObject? Find(string name) => UnitySim.Scene.Objects().FirstOrDefault(g => g.name == name && g.activeSelf);
        public static GameObject? FindWithTag(string tag) => UnitySim.Scene.Objects().FirstOrDefault(g => g.tag == tag && g.activeSelf);
        public static GameObject[] FindGameObjectsWithTag(string tag) => UnitySim.Scene.Objects().Where(g => g.tag == tag && g.activeSelf).ToArray();
    }

    public class Component : Object
    {
        private GameObject? _gameObject;
        internal void Attach(GameObject go) { _gameObject = go; name = go.name; }
        public GameObject gameObject => _gameObject ?? throw new InvalidOperationException("This component is not attached to a GameObject. In Unity, components are made with AddComponent, never with new.");
        public Transform transform => gameObject.transform;
        public string tag { get => gameObject.tag; set => gameObject.tag = value; }
        public bool CompareTag(string tag) => gameObject.CompareTag(tag);
        public T? GetComponent<T>() => gameObject.GetComponent<T>();
        public Component? GetComponent(Type type) => gameObject.GetComponent(type);
        public bool TryGetComponent<T>(out T component) => gameObject.TryGetComponent(out component);
        public T[] GetComponents<T>() => gameObject.GetComponents<T>();
        public void SendMessage(string methodName, object? value = null) => gameObject.SendMessage(methodName, value);
        internal virtual void CopyFrom(Component source) { }
    }

    public class Behaviour : Component { public bool enabled { get; set; } = true; public bool isActiveAndEnabled => enabled && gameObject.activeInHierarchy; }

    public class Coroutine { internal IEnumerator Routine = null!; internal float WaitUntil; internal bool Done; internal MonoBehaviour Owner = null!; internal Func<bool>? Condition; }
    public class YieldInstruction { }
    public sealed class WaitForSeconds : YieldInstruction { internal readonly float Seconds; public WaitForSeconds(float seconds) { Seconds = seconds; } }
    public sealed class WaitForFixedUpdate : YieldInstruction { }
    public sealed class WaitForEndOfFrame : YieldInstruction { }
    public sealed class WaitUntil : CustomYieldInstruction { internal readonly Func<bool> Predicate; public WaitUntil(Func<bool> predicate) { Predicate = predicate; } public override bool keepWaiting => !Predicate(); }
    public sealed class WaitWhile : CustomYieldInstruction { internal readonly Func<bool> Predicate; public WaitWhile(Func<bool> predicate) { Predicate = predicate; } public override bool keepWaiting => Predicate(); }
    public abstract class CustomYieldInstruction : IEnumerator { public abstract bool keepWaiting { get; } public object? Current => null; public bool MoveNext() => keepWaiting; public void Reset() { } }

    public class MonoBehaviour : Behaviour
    {
        internal readonly List<Coroutine> Coroutines = new();
        internal bool Started;
        public static void print(object? message) => Debug.Log(message);
        public Coroutine StartCoroutine(IEnumerator routine)
        {
            var co = new Coroutine { Routine = routine, Owner = this };
            Coroutines.Add(co);
            UnitySim.Scene.StepCoroutine(co);   // like Unity, runs up to the first yield straight away
            return co;
        }
        public void StopCoroutine(Coroutine routine) { if (routine != null) { routine.Done = true; Coroutines.Remove(routine); } }
        public void StopAllCoroutines() { foreach (var c in Coroutines) c.Done = true; Coroutines.Clear(); }
        public void Invoke(string methodName, float time) => StartCoroutine(InvokeLater(methodName, time));
        private IEnumerator InvokeLater(string methodName, float time) { yield return new WaitForSeconds(time); UnitySim.Scene.Send(this, methodName, []); }
    }

    public sealed class Transform : Component, IEnumerable
    {
        public Vector3 position { get; set; }
        public Quaternion rotation { get; set; } = Quaternion.identity;
        public Vector3 localScale { get; set; } = Vector3.one;
        public Vector3 localPosition { get => position; set => position = value; }
        public Quaternion localRotation { get => rotation; set => rotation = value; }
        public Vector3 eulerAngles { get => rotation.eulerAngles; set => rotation = Quaternion.Euler(value); }
        public Vector3 forward { get => rotation * Vector3.forward; set => rotation = Quaternion.LookRotation(value); }
        public Vector3 right => rotation * Vector3.right;
        public Vector3 up => rotation * Vector3.up;
        public Transform? parent => null;
        public int childCount => 0;

        public void Translate(Vector3 translation) => Translate(translation, Space.Self);
        public void Translate(float x, float y, float z) => Translate(new Vector3(x, y, z));
        public void Translate(Vector3 translation, Space relativeTo) => position += relativeTo == Space.Self ? rotation * translation : translation;
        public void Rotate(Vector3 eulers) => Rotate(eulers, Space.Self);
        public void Rotate(float x, float y, float z) => Rotate(new Vector3(x, y, z));
        public void Rotate(Vector3 eulers, Space relativeTo)
            => rotation = relativeTo == Space.Self ? rotation * Quaternion.Euler(eulers) : Quaternion.Euler(eulers) * rotation;
        public void Rotate(Vector3 axis, float angle) => rotation = rotation * Quaternion.AngleAxis(angle, axis);
        public void LookAt(Transform target) => LookAt(target.position);
        public void LookAt(Vector3 worldPosition) { var d = worldPosition - position; if (d.sqrMagnitude > 1e-10f) rotation = Quaternion.LookRotation(d); }
        public Vector3 TransformDirection(Vector3 direction) => rotation * direction;
        public Vector3 TransformPoint(Vector3 p) => position + rotation * Vector3.Scale(p, localScale);
        public Vector3 InverseTransformPoint(Vector3 p) => Quaternion.Inverse(rotation) * (p - position);
        public void SetPositionAndRotation(Vector3 p, Quaternion r) { position = p; rotation = r; }
        public IEnumerator GetEnumerator() { yield break; }
        internal override void CopyFrom(Component s) { var t = (Transform)s; position = t.position; rotation = t.rotation; localScale = t.localScale; }
    }

    public class Rigidbody : Component
    {
        public Vector3 linearVelocity { get; set; }
        [Obsolete("velocity has been renamed to linearVelocity.")]
        public Vector3 velocity { get => linearVelocity; set => linearVelocity = value; }
        public Vector3 angularVelocity { get; set; }
        public float mass { get; set; } = 1f;
        public float linearDamping { get; set; }
        public bool useGravity { get; set; } = true;
        public bool isKinematic { get; set; }
        public Vector3 position { get => transform.position; set => transform.position = value; }
        public Quaternion rotation { get => transform.rotation; set => transform.rotation = value; }
        public void AddForce(Vector3 force, ForceMode mode = ForceMode.Force)
        {
            if (isKinematic) return;
            float dt = Time.fixedDeltaTime;
            linearVelocity += mode switch
            {
                ForceMode.Force => force / mass * dt,
                ForceMode.Acceleration => force * dt,
                ForceMode.Impulse => force / mass,
                _ => force,
            };
        }
        public void AddForce(float x, float y, float z, ForceMode mode = ForceMode.Force) => AddForce(new Vector3(x, y, z), mode);
        public void MovePosition(Vector3 position) => transform.position = position;
        public void MoveRotation(Quaternion rot) => transform.rotation = rot;
        internal override void CopyFrom(Component s) { var r = (Rigidbody)s; linearVelocity = r.linearVelocity; mass = r.mass; linearDamping = r.linearDamping; useGravity = r.useGravity; isKinematic = r.isKinematic; }
    }

    public class Collider : Component
    {
        public bool isTrigger { get; set; }
        public bool enabled { get; set; } = true;
        public Rigidbody? attachedRigidbody => GetComponent<Rigidbody>();
        public virtual Bounds bounds => new(transform.position, Vector3.zero);
        internal virtual bool Raycast(Ray ray, out float distance, out Vector3 normal) { distance = 0; normal = Vector3.zero; return false; }
        public Vector3 ClosestPoint(Vector3 p) { var b = bounds; return Vector3.Max(b.min, Vector3.Min(b.max, p)); }
    }

    public class SphereCollider : Collider
    {
        public float radius { get; set; } = 0.5f;
        public Vector3 center { get; set; }
        internal float WorldRadius => radius * MathF.Max(MathF.Abs(transform.localScale.x), MathF.Max(MathF.Abs(transform.localScale.y), MathF.Abs(transform.localScale.z)));
        internal Vector3 WorldCenter => transform.position + center;
        public override Bounds bounds => new(WorldCenter, Vector3.one * WorldRadius * 2);
        internal override bool Raycast(Ray ray, out float distance, out Vector3 normal)
        {
            distance = 0; normal = Vector3.zero;
            var oc = ray.origin - WorldCenter;
            float b = Vector3.Dot(oc, ray.direction), c = oc.sqrMagnitude - WorldRadius * WorldRadius;
            if (c <= 0) return false;   // like Unity, a ray that starts inside a collider doesn't hit it
            if (b > 0) return false;
            float disc = b * b - c;
            if (disc < 0) return false;
            distance = MathF.Max(0, -b - MathF.Sqrt(disc));
            normal = (ray.GetPoint(distance) - WorldCenter).normalized;
            return true;
        }
        internal override void CopyFrom(Component s) { var c = (SphereCollider)s; radius = c.radius; center = c.center; isTrigger = c.isTrigger; }
    }

    public class BoxCollider : Collider
    {
        public Vector3 size { get; set; } = Vector3.one;
        public Vector3 center { get; set; }
        public override Bounds bounds => new(transform.position + center, Vector3.Scale(size, transform.localScale));   // axis-aligned: rotation is ignored
        internal override bool Raycast(Ray ray, out float distance, out Vector3 normal)
        {
            distance = 0; normal = Vector3.zero;
            var b = bounds;
            if (b.Contains(ray.origin)) return false;   // like Unity, a ray that starts inside a collider doesn't hit it
            float tmin = 0, tmax = float.PositiveInfinity;
            int axis = -1; float sign = 0;
            for (int i = 0; i < 3; i++)
            {
                float o = i == 0 ? ray.origin.x : i == 1 ? ray.origin.y : ray.origin.z;
                float d = i == 0 ? ray.direction.x : i == 1 ? ray.direction.y : ray.direction.z;
                float mn = i == 0 ? b.min.x : i == 1 ? b.min.y : b.min.z, mx = i == 0 ? b.max.x : i == 1 ? b.max.y : b.max.z;
                if (MathF.Abs(d) < 1e-8f) { if (o < mn || o > mx) return false; continue; }
                float t1 = (mn - o) / d, t2 = (mx - o) / d, s = -1;
                if (t1 > t2) { (t1, t2) = (t2, t1); s = 1; }
                if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
                tmax = MathF.Min(tmax, t2);
                if (tmin > tmax) return false;
            }
            distance = tmin;
            normal = axis == 0 ? new Vector3(sign, 0, 0) : axis == 1 ? new Vector3(0, sign, 0) : axis == 2 ? new Vector3(0, 0, sign) : -ray.direction;
            return true;
        }
        internal override void CopyFrom(Component s) { var c = (BoxCollider)s; size = c.size; center = c.center; isTrigger = c.isTrigger; }
    }

    public class CapsuleCollider : SphereCollider { public float height { get; set; } = 2f; }

    public class Collision
    {
        internal Collision(Collider collider, Vector3 relativeVelocity) { this.collider = collider; this.relativeVelocity = relativeVelocity; }
        public Collider collider { get; }
        public GameObject gameObject => collider.gameObject;
        public Transform transform => collider.transform;
        public Rigidbody? rigidbody => collider.attachedRigidbody;
        public Vector3 relativeVelocity { get; }
    }

    public static class Physics
    {
        public static Vector3 gravity { get; set; } = new(0, -9.81f, 0);
        public static bool Raycast(Vector3 origin, Vector3 direction, float maxDistance = float.PositiveInfinity) => Raycast(origin, direction, out _, maxDistance);
        public static bool Raycast(Vector3 origin, Vector3 direction, out RaycastHit hitInfo, float maxDistance = float.PositiveInfinity)
            => Raycast(new Ray(origin, direction), out hitInfo, maxDistance);
        public static bool Raycast(Ray ray, out RaycastHit hitInfo, float maxDistance = float.PositiveInfinity)
        {
            hitInfo = default;
            var hits = RaycastAll(ray, maxDistance);
            if (hits.Length == 0) return false;
            hitInfo = hits[0];
            return true;
        }
        public static RaycastHit[] RaycastAll(Ray ray, float maxDistance = float.PositiveInfinity)
            => UnitySim.Scene.Colliders()
                .Select(c => c.Raycast(ray, out var d, out var n) && d <= maxDistance ? new RaycastHit { collider = c, distance = d, point = ray.GetPoint(d), normal = n } : (RaycastHit?)null)
                .Where(h => h != null).Select(h => h!.Value).OrderBy(h => h.distance).ToArray();
        public static Collider[] OverlapSphere(Vector3 position, float radius)
            => UnitySim.Scene.Colliders().Where(c => (c.ClosestPoint(position) - position).sqrMagnitude <= radius * radius
                || (c is SphereCollider s && (s.WorldCenter - position).magnitude <= radius + s.WorldRadius)).ToArray();
    }

    public class Renderer : Component { public Material material { get; set; } = new(); public bool enabled { get; set; } = true; }
    public class MeshRenderer : Renderer { }
    public class Material : Object { public Color color { get; set; } = Color.white; }
    public class AudioSource : Behaviour { public int PlayCount { get; private set; } public void Play() => PlayCount++; public void PlayOneShot(object clip) => PlayCount++; }

    public class ScriptableObject : Object
    {
        public static T CreateInstance<T>() where T : ScriptableObject { var so = (T)Activator.CreateInstance(typeof(T), nonPublic: true)!; so.name = typeof(T).Name; UnitySim.Scene.Send(so, "OnEnable", []); return so; }
    }

    /// <summary>Small saved settings (high scores, volume). Kept in memory here; Unity saves them to disk.</summary>
    public static class PlayerPrefs
    {
        internal static readonly Dictionary<string, object> Store = new();
        public static void SetInt(string key, int value) => Store[key] = value;
        public static int GetInt(string key, int defaultValue = 0) => Store.TryGetValue(key, out var v) && v is int i ? i : defaultValue;
        public static void SetFloat(string key, float value) => Store[key] = value;
        public static float GetFloat(string key, float defaultValue = 0f) => Store.TryGetValue(key, out var v) && v is float f ? f : defaultValue;
        public static void SetString(string key, string value) => Store[key] = value;
        public static string GetString(string key, string defaultValue = "") => Store.TryGetValue(key, out var v) && v is string s ? s : defaultValue;
        public static bool HasKey(string key) => Store.ContainsKey(key);
        public static void DeleteKey(string key) => Store.Remove(key);
        public static void DeleteAll() => Store.Clear();
        public static void Save() { }
    }

    public static class Application { public static bool isPlaying => true; public static int targetFrameRate { get; set; } = -1; public static void Quit() { } }
}

namespace UnityEngine.SceneManagement
{
    public struct Scene { public string name { get; internal set; } public int buildIndex { get; internal set; } }
    public static class SceneManager
    {
        internal static List<string> Loads = new();
        public static Scene GetActiveScene() => new() { name = "SampleScene", buildIndex = 0 };
        public static void LoadScene(string sceneName) => Loads.Add(sceneName);
        public static void LoadScene(int buildIndex) => Loads.Add("#" + buildIndex);
    }
}

namespace CodeForge.Sim
{
    using UnityEngine;

    /// <summary>The simulated Unity player loop, used by lessons' tests.</summary>
    public sealed class UnitySim
    {
        public static UnitySim Scene { get; private set; } = new();
        internal static bool CreatingPrefab;

        private readonly List<GameObject> _objects = new();
        private readonly List<(Object Obj, float At)> _destroyQueue = new();
        private readonly HashSet<(Collider, Collider)> _touching = new();
        private float _fixedAccumulator;
        public float? GroundY;

        /// <summary>Starts a fresh, empty scene: clears objects, input, time and physics settings.</summary>
        public static UnitySim Start()
        {
            Scene = new UnitySim();
            Input.Held.Clear(); Input.Down.Clear(); Input.Up.Clear(); Input.Axes.Clear(); Input.Buttons.Clear(); Input.ButtonsDown.Clear();
            Time.time = 0; Time.frameCount = 0; Time.deltaTime = 0.02f; Time.fixedDeltaTime = 0.02f; Time.timeScale = 1;
            Physics.gravity = new Vector3(0, -9.81f, 0);
            UnityEngine.Random.InitState(0);
            UnityEngine.SceneManagement.SceneManager.Loads.Clear();
            return Scene;
        }

        /// <summary>Makes a prefab: a GameObject that is not in the scene (no Awake, Start or Update) until instantiated.</summary>
        public static GameObject Prefab(string name, params Type[] components)
        {
            CreatingPrefab = true;
            try { var go = new GameObject(name, false); foreach (var t in components) go.AddComponent(t); return go; }
            finally { CreatingPrefab = false; }
        }

        public static IReadOnlyList<string> LoadedScenes => UnityEngine.SceneManagement.SceneManager.Loads;

        public IEnumerable<GameObject> Objects() => _objects.Where(o => !o.Destroyed).ToList();
        public IEnumerable<Component> Components() => Objects().Where(o => o.activeSelf).SelectMany(o => o.components.Where(c => !c.Destroyed)).ToList();
        internal IEnumerable<Collider> Colliders() => Components().OfType<Collider>().Where(c => c.enabled).ToList();
        public int Count(string tag) => Objects().Count(o => o.tag == tag);
        public GameObject[] WithTag(string tag) => Objects().Where(o => o.tag == tag).ToArray();
        public T[] All<T>() => Components().OfType<T>().ToArray();

        internal void Register(GameObject go) => _objects.Add(go);

        internal void Awake(Component c)
        {
            if (c is MonoBehaviour mb && !c.Destroyed) Send(mb, "Awake", []);
        }

        internal void ScheduleDestroy(Object obj, float delay) => _destroyQueue.Add((obj, Time.time + delay));

        /// <summary>Copies a prefab (or any scene object) the way Instantiate does: every component and its fields.</summary>
        internal T Clone<T>(T original, Vector3? position, Quaternion? rotation) where T : Object
        {
            GameObject source = original as GameObject ?? (original as Component)?.gameObject ?? throw new ArgumentException("The Object you want to instantiate is null or not a GameObject or Component.");
            var copy = new GameObject(source.name + "(Clone)", false) { tag = source.tag, layer = source.layer };
            copy.InScene = true;
            copy.transform.CopyFrom(source.transform);
            if (position is Vector3 p) copy.transform.position = p;
            if (rotation is Quaternion r) copy.transform.rotation = r;
            var map = new Dictionary<Component, Component> { [source.transform] = copy.transform };
            foreach (var c in source.components.Where(c => c is not Transform && !c.Destroyed))
            {
                var nc = (Component)Activator.CreateInstance(c.GetType(), nonPublic: true)!;
                nc.Attach(copy);
                nc.CopyFrom(c);
                CopyScriptFields(c, nc);
                copy.components.Add(nc);
                map[c] = nc;
            }
            // References to the original's own components or GameObject now point at the copy's.
            foreach (var nc in copy.components.OfType<MonoBehaviour>())
                foreach (var f in ScriptFields(nc.GetType()))
                {
                    var v = f.GetValue(nc);
                    if (v is Component oc && map.TryGetValue(oc, out var rep)) f.SetValue(nc, rep);
                    else if (ReferenceEquals(v, source)) f.SetValue(nc, copy);
                }
            Register(copy);
            foreach (var c in copy.components.ToList()) Awake(c);
            return original is GameObject ? (T)(Object)copy : (T)(Object)copy.components[source.components.IndexOf((Component)(Object)original)];
        }

        private static IEnumerable<FieldInfo> ScriptFields(Type t)
        {
            for (var cur = t; cur != null && cur.Assembly != typeof(UnitySim).Assembly; cur = cur.BaseType)
                foreach (var f in cur.GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly))
                    if (!typeof(Delegate).IsAssignableFrom(f.FieldType)) yield return f;   // event subscribers are not copied
        }
        private static void CopyScriptFields(Component from, Component to)
        {
            foreach (var f in ScriptFields(from.GetType()))
            {
                var v = f.GetValue(from);
                // Lists and arrays are copied, like Unity's serializer does; other objects are shared references.
                if (v is Array arr) v = arr.Clone();
                else if (v != null && v.GetType().IsGenericType && v.GetType().GetGenericTypeDefinition() == typeof(List<>)) v = Activator.CreateInstance(v.GetType(), v);
                f.SetValue(to, v);
            }
        }

        /// <summary>Calls a Unity message (Update, OnTriggerEnter, …) on a script if it declares one, at any access level.</summary>
        internal void Send(object target, string method, object?[] args)
        {
            if (target is Behaviour b && (!b.enabled || b.Destroyed)) { if (method != "Awake") return; }
            for (var t = target.GetType(); t != null && t.Assembly != typeof(UnitySim).Assembly; t = t.BaseType)
            {
                var m = t.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly)
                    .FirstOrDefault(m => m.Name == method && m.GetParameters().Length == args.Length
                        && m.GetParameters().Select((p, i) => args[i] == null || p.ParameterType.IsInstanceOfType(args[i])).All(x => x));
                if (m == null) continue;
                object? ret;
                try { ret = m.Invoke(target, args); }
                catch (TargetInvocationException tie) when (tie.InnerException != null)
                {
                    System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(tie.InnerException).Throw();
                    throw;
                }
                if (ret is IEnumerator routine && target is MonoBehaviour mb) mb.StartCoroutine(routine);   // IEnumerator Start()
                return;
            }
        }
        internal void Send(GameObject go, string method, object?[] args) { foreach (var mb in go.components.OfType<MonoBehaviour>().ToList()) Send(mb, method, args); }

        private IEnumerable<MonoBehaviour> Live() => Components().OfType<MonoBehaviour>().Where(m => m.enabled && !m.Destroyed).ToList();

        // ---- input ----
        public static void Press(KeyCode key) { if (Input.Held.Add(key)) Input.Down.Add(key); }
        public static void Release(KeyCode key) { if (Input.Held.Remove(key)) Input.Up.Add(key); }
        public static void ReleaseAll() { foreach (var k in Input.Held.ToList()) Release(k); Input.Axes.Clear(); Input.Buttons.Clear(); }
        public static void SetAxis(string axis, float value) => Input.Axes[axis] = value;
        public static void PressButton(string button) { if (Input.Buttons.Add(button)) Input.ButtonsDown.Add(button); }
        public static void MouseAt(Vector3 screenPosition) => Input.mousePosition = screenPosition;

        // ---- the player loop ----
        /// <summary>One frame: Start for new scripts, then FixedUpdate + physics (as many 0.02 s steps as fit), Update,
        /// coroutines, LateUpdate, then objects destroyed this frame are removed.</summary>
        public void Frame(float deltaTime = 0.02f)
        {
            ProcessDestroys();   // Destroy() called between frames (e.g. in Awake) finished at the end of that frame
            Time.deltaTime = deltaTime;
            Time.frameCount++;
            foreach (var mb in Live().Where(m => !m.Started)) { mb.Started = true; Send(mb, "Start", []); }
            _fixedAccumulator += deltaTime;
            while (_fixedAccumulator >= Time.fixedDeltaTime - 1e-6f)
            {
                _fixedAccumulator -= Time.fixedDeltaTime;
                foreach (var mb in Live().Where(m => m.Started)) Send(mb, "FixedUpdate", []);
                PhysicsStep(Time.fixedDeltaTime);
            }
            Time.time += deltaTime;
            foreach (var mb in Live().Where(m => m.Started)) Send(mb, "Update", []);
            foreach (var mb in Live()) foreach (var co in mb.Coroutines.ToList()) StepCoroutine(co);
            foreach (var mb in Live().Where(m => m.Started)) Send(mb, "LateUpdate", []);
            Input.Down.Clear(); Input.Up.Clear(); Input.ButtonsDown.Clear();
            ProcessDestroys();
        }
        public void Frames(int count, float deltaTime = 0.02f) { for (int i = 0; i < count; i++) Frame(deltaTime); }
        /// <summary>Runs frames until the given number of seconds of game time have passed.</summary>
        public void Seconds(float seconds, float deltaTime = 0.02f) { int n = (int)MathF.Round(seconds / deltaTime); Frames(n, deltaTime); }

        internal void StepCoroutine(Coroutine co)
        {
            if (co.Done) return;
            if (co.Condition != null) { if (co.Condition()) return; co.Condition = null; }
            if (Time.time + 1e-5f < co.WaitUntil) return;
            if (!co.Routine.MoveNext()) { co.Done = true; co.Owner.Coroutines.Remove(co); return; }
            switch (co.Routine.Current)
            {
                case WaitForSeconds w: co.WaitUntil = Time.time + w.Seconds; break;
                case CustomYieldInstruction c: co.Condition = () => c.keepWaiting; break;
                default: co.WaitUntil = 0; break;
            }
        }

        private void ProcessDestroys()
        {
            foreach (var item in _destroyQueue.Where(d => d.At <= Time.time + 1e-5f).ToList())
            {
                _destroyQueue.Remove(item);
                if (item.Obj.Destroyed) continue;
                if (item.Obj is GameObject go)
                {
                    Send(go, "OnDestroy", []);
                    go.Destroyed = true;
                    foreach (var c in go.components) c.Destroyed = true;
                }
                else if (item.Obj is Component c)
                {
                    if (c is Transform) throw new InvalidOperationException("Can't destroy Transform component. Destroy the GameObject instead.");
                    if (c is MonoBehaviour m) Send(m, "OnDestroy", []);
                    c.Destroyed = true;
                }
                else item.Obj.Destroyed = true;
            }
        }

        private void PhysicsStep(float dt)
        {
            foreach (var rb in Components().OfType<Rigidbody>().Where(r => !r.isKinematic).ToList())
            {
                var v = rb.linearVelocity;
                if (rb.useGravity) v += Physics.gravity * dt;
                if (rb.linearDamping > 0) v *= 1f / (1f + rb.linearDamping * dt);
                var p = rb.transform.position + v * dt;
                if (GroundY is float g && p.y < g) { p.y = g; if (v.y < 0) v.y = 0; }
                rb.linearVelocity = v;
                rb.transform.position = p;
            }
            DetectContacts();
        }

        private static bool Overlaps(Collider a, Collider b)
        {
            if (a is SphereCollider sa && b is SphereCollider sb) return (sa.WorldCenter - sb.WorldCenter).magnitude <= sa.WorldRadius + sb.WorldRadius;
            if (a is SphereCollider s1) return (b.ClosestPoint(s1.WorldCenter) - s1.WorldCenter).magnitude <= s1.WorldRadius;
            if (b is SphereCollider s2) return (a.ClosestPoint(s2.WorldCenter) - s2.WorldCenter).magnitude <= s2.WorldRadius;
            return a.bounds.Intersects(b.bounds);
        }

        /// <summary>Unity sends trigger and collision messages only when at least one of the pair has a Rigidbody.</summary>
        private void DetectContacts()
        {
            var cols = Colliders().ToList();
            var now = new HashSet<(Collider, Collider)>();
            for (int i = 0; i < cols.Count; i++)
                for (int j = i + 1; j < cols.Count; j++)
                {
                    var (a, b) = (cols[i], cols[j]);
                    if (a.gameObject == b.gameObject) continue;
                    if (a.attachedRigidbody == null && b.attachedRigidbody == null) continue;
                    if (Overlaps(a, b)) now.Add((a, b));
                }
            foreach (var (a, b) in now.Except(_touching).ToList()) Contact(a, b, "Enter");
            foreach (var (a, b) in now.Intersect(_touching).ToList()) Contact(a, b, "Stay");
            foreach (var (a, b) in _touching.Except(now).ToList()) if (!a.Destroyed && !b.Destroyed) Contact(a, b, "Exit");
            _touching.Clear();
            _touching.UnionWith(now);
        }

        private void Contact(Collider a, Collider b, string phase)
        {
            if (a.isTrigger || b.isTrigger)
            {
                Send(a.gameObject, "OnTrigger" + phase, [b]);
                Send(b.gameObject, "OnTrigger" + phase, [a]);
            }
            else
            {
                var rel = (b.attachedRigidbody?.linearVelocity ?? Vector3.zero) - (a.attachedRigidbody?.linearVelocity ?? Vector3.zero);
                Send(a.gameObject, "OnCollision" + phase, [new Collision(b, rel)]);
                Send(b.gameObject, "OnCollision" + phase, [new Collision(a, -rel)]);
            }
        }

        /// <summary>Sends OnTriggerEnter to both objects straight away, as if they had just started overlapping.</summary>
        public void Trigger(GameObject a, GameObject b)
        {
            var ca = a.GetComponent<Collider>() ?? throw new InvalidOperationException(a.name + " has no Collider.");
            var cb = b.GetComponent<Collider>() ?? throw new InvalidOperationException(b.name + " has no Collider.");
            Send(a, "OnTriggerEnter", [cb]);
            Send(b, "OnTriggerEnter", [ca]);
        }
        /// <summary>Sends OnCollisionEnter to both objects straight away.</summary>
        public void Collide(GameObject a, GameObject b, Vector3 relativeVelocity = default)
        {
            var ca = a.GetComponent<Collider>() ?? throw new InvalidOperationException(a.name + " has no Collider.");
            var cb = b.GetComponent<Collider>() ?? throw new InvalidOperationException(b.name + " has no Collider.");
            Send(a, "OnCollisionEnter", [new Collision(cb, relativeVelocity)]);
            Send(b, "OnCollisionEnter", [new Collision(ca, -relativeVelocity)]);
        }
    }
}
