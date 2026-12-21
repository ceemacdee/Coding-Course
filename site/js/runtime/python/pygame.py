"""A small, faithful subset of pygame-ce for CodeForge.

Real pygame needs a window, which a browser sandbox doesn't have. This module gives lessons the same API
(pygame.init, display, the event queue, Clock, Rect, Vector2, Surface, draw, sprite.Sprite / Group and the
collision helpers) so programs are written exactly as they would be for `pip install pygame-ce` on a computer.
Nothing is drawn on screen: drawing calls are recorded, the clock doesn't sleep (each tick advances simulated
time), and keys are pressed by the lesson's tests through `pygame._sim`.

When a program's game loop runs with nobody pressing keys (the Run button), the simulator ends it after
`_sim.max_frames` frames (10 seconds of game time at 60 FPS) by posting a QUIT event, like closing the window.
"""
import math as _math
import sys as _sys
import types as _types

__all__ = []
version = _types.SimpleNamespace(ver="2.5.2", vernum=(2, 5, 2))
IS_CE = True

# ---------------------------------------------------------------- constants
QUIT = 256
ACTIVEEVENT = 32768
KEYDOWN = 768
KEYUP = 769
MOUSEMOTION = 1024
MOUSEBUTTONDOWN = 1025
MOUSEBUTTONUP = 1026
USEREVENT = 32866
WINDOWCLOSE = 32787

K_BACKSPACE = 8
K_TAB = 9
K_RETURN = 13
K_ESCAPE = 27
K_SPACE = 32
K_0, K_1, K_2, K_3, K_4, K_5, K_6, K_7, K_8, K_9 = range(48, 58)
for _i, _c in enumerate("abcdefghijklmnopqrstuvwxyz"):
    globals()["K_" + _c] = 97 + _i
K_RIGHT = 1073741903
K_LEFT = 1073741904
K_DOWN = 1073741905
K_UP = 1073741906
K_LSHIFT = 1073742049
K_RSHIFT = 1073742053
K_LCTRL = 1073742048

SRCALPHA = 65536
FULLSCREEN = -2147483648
RESIZABLE = 16

_KEY_NAMES = {K_SPACE: "space", K_RETURN: "return", K_ESCAPE: "escape", K_LEFT: "left", K_RIGHT: "right",
              K_UP: "up", K_DOWN: "down", K_TAB: "tab", K_BACKSPACE: "backspace", K_LSHIFT: "left shift"}


class error(RuntimeError):
    pass


# ---------------------------------------------------------------- simulator state (not part of pygame)
class _Sim:
    def __init__(self):
        self.reset()

    def reset(self):
        self.held = set()
        self.queue = []
        self.ticks = 0
        self.frames = 0
        self.max_frames = 600
        self.quit_sent = False
        self.screen = None
        self.mouse = (0, 0)
        self.mouse_buttons = [False, False, False]
        self.script = {}           # frame number -> list of ("press"|"release", key)
        self.initialized = False
        self.caption = ""

    # --- input, used by tests
    def press(self, key):
        """Holds a key down and queues its KEYDOWN event."""
        if key not in self.held:
            self.held.add(key)
            self.queue.append(event.Event(KEYDOWN, key=key, mod=0, unicode=_unicode(key)))

    def release(self, key):
        if key in self.held:
            self.held.discard(key)
            self.queue.append(event.Event(KEYUP, key=key, mod=0))

    def tap(self, key):
        """Presses and releases a key: a KEYDOWN and a KEYUP event, with the key not held afterwards."""
        self.press(key)
        self.release(key)

    def release_all(self):
        for k in list(self.held):
            self.release(k)

    def click(self, pos, button=1):
        self.mouse = tuple(pos)
        self.queue.append(event.Event(MOUSEBUTTONDOWN, pos=tuple(pos), button=button))
        self.queue.append(event.Event(MOUSEBUTTONUP, pos=tuple(pos), button=button))

    def at_frame(self, frame, action, key):
        """Schedules a key press/release for when the game loop reaches the given frame (for whole-program tests)."""
        self.script.setdefault(frame, []).append((action, key))

    def advance(self, ms):
        self.ticks += int(ms)


_sim = _Sim()


def _unicode(key):
    return chr(key) if 32 <= key < 127 else ""


def init():
    _sim.initialized = True
    return (5, 0)


def quit():
    _sim.initialized = False


def get_init():
    return _sim.initialized


# ---------------------------------------------------------------- Color
_NAMED = {
    "black": (0, 0, 0), "white": (255, 255, 255), "red": (255, 0, 0), "green": (0, 255, 0), "blue": (0, 0, 255),
    "yellow": (255, 255, 0), "orange": (255, 165, 0), "purple": (160, 32, 240), "gray": (190, 190, 190),
    "grey": (190, 190, 190), "darkgray": (169, 169, 169), "cyan": (0, 255, 255), "magenta": (255, 0, 255),
    "gold": (255, 215, 0), "skyblue": (135, 206, 235), "darkgreen": (0, 100, 0), "brown": (165, 42, 42),
    "silver": (192, 192, 192), "dodgerblue": (30, 144, 255), "navy": (0, 0, 128), "lime": (0, 255, 0),
    "pink": (255, 192, 203), "hotpink": (255, 105, 180), "violet": (238, 130, 238), "indigo": (75, 0, 130),
    "teal": (0, 128, 128), "olive": (128, 128, 0), "maroon": (176, 48, 96), "crimson": (220, 20, 60),
    "coral": (255, 127, 80), "salmon": (250, 128, 114), "tomato": (255, 99, 71), "orangered": (255, 69, 0),
    "khaki": (240, 230, 140), "beige": (245, 245, 220), "tan": (210, 180, 140), "chocolate": (210, 105, 30),
    "forestgreen": (34, 139, 34), "seagreen": (46, 139, 87), "limegreen": (50, 205, 50), "springgreen": (0, 255, 127),
    "darkblue": (0, 0, 139), "royalblue": (65, 105, 225), "steelblue": (70, 130, 180), "lightblue": (173, 216, 230),
    "midnightblue": (25, 25, 112), "turquoise": (64, 224, 208), "aquamarine": (127, 255, 212), "aqua": (0, 255, 255),
    "lightgray": (211, 211, 211), "lightgrey": (211, 211, 211), "darkgrey": (169, 169, 169), "dimgray": (105, 105, 105),
    "slategray": (112, 128, 144), "darkred": (139, 0, 0), "firebrick": (178, 34, 34), "darkorange": (255, 140, 0),
    "lightyellow": (255, 255, 224), "ivory": (255, 255, 240), "snow": (255, 250, 250), "lavender": (230, 230, 250),
    "plum": (221, 160, 221), "orchid": (218, 112, 214), "darkviolet": (148, 0, 211), "goldenrod": (218, 165, 32),
    "sienna": (160, 82, 45), "peru": (205, 133, 63), "wheat": (245, 222, 179), "mintcream": (245, 255, 250),
    "deepskyblue": (0, 191, 255), "cornflowerblue": (100, 149, 237), "darkslategray": (47, 79, 79),
    "yellowgreen": (154, 205, 50), "chartreuse": (127, 255, 0), "lawngreen": (124, 252, 0),
}


class Color(tuple):
    def __new__(cls, r, g=None, b=None, a=255):
        if g is None:
            if isinstance(r, str):
                key = r.lower().replace(" ", "")
                if key.startswith("#"):
                    h = key[1:]
                    vals = [int(h[i:i + 2], 16) for i in range(0, len(h), 2)]
                    return super().__new__(cls, tuple(vals + [255])[:4])
                if key not in _NAMED:
                    raise ValueError("invalid color name")
                return super().__new__(cls, _NAMED[key] + (255,))
            r, g, b, *rest = tuple(r) + (255,) * (4 - len(tuple(r)))
            a = rest[0] if rest else 255
        for v in (r, g, b, a):
            if not 0 <= int(v) <= 255:
                raise ValueError("invalid color argument")
        return super().__new__(cls, (int(r), int(g), int(b), int(a)))

    r = property(lambda s: s[0])
    g = property(lambda s: s[1])
    b = property(lambda s: s[2])
    a = property(lambda s: s[3])


def _color(c):
    return Color(c)


# ---------------------------------------------------------------- Vector2
class Vector2:
    __slots__ = ("x", "y")

    def __init__(self, x=0.0, y=None):
        if y is None:
            if isinstance(x, (int, float)):
                y = x
            else:
                x, y = x
        self.x = float(x)
        self.y = float(y)

    def __iter__(self):
        yield self.x
        yield self.y

    def __len__(self):
        return 2

    def __getitem__(self, i):
        return (self.x, self.y)[i]

    def __setitem__(self, i, v):
        if i in (0, -2):
            self.x = float(v)
        elif i in (1, -1):
            self.y = float(v)
        else:
            raise IndexError("Vector2 index out of range")

    @staticmethod
    def _o(other):
        if isinstance(other, Vector2):
            return other.x, other.y
        x, y = other
        return float(x), float(y)

    def __add__(self, o):
        ox, oy = self._o(o)
        return Vector2(self.x + ox, self.y + oy)

    __radd__ = __add__

    def __sub__(self, o):
        ox, oy = self._o(o)
        return Vector2(self.x - ox, self.y - oy)

    def __rsub__(self, o):
        ox, oy = self._o(o)
        return Vector2(ox - self.x, oy - self.y)

    def __mul__(self, o):
        if isinstance(o, (int, float)):
            return Vector2(self.x * o, self.y * o)
        ox, oy = self._o(o)
        return self.x * ox + self.y * oy          # vector * vector is the dot product, like pygame

    def __rmul__(self, o):
        return self.__mul__(o)

    def __truediv__(self, o):
        return Vector2(self.x / o, self.y / o)

    def __floordiv__(self, o):
        return Vector2(self.x // o, self.y // o)

    def __neg__(self):
        return Vector2(-self.x, -self.y)

    def __pos__(self):
        return Vector2(self.x, self.y)

    def __iadd__(self, o):
        ox, oy = self._o(o)
        self.x += ox
        self.y += oy
        return self

    def __isub__(self, o):
        ox, oy = self._o(o)
        self.x -= ox
        self.y -= oy
        return self

    def __imul__(self, o):
        self.x *= o
        self.y *= o
        return self

    def __eq__(self, o):
        try:
            ox, oy = self._o(o)
        except (TypeError, ValueError):
            return NotImplemented
        return abs(self.x - ox) < 1e-6 and abs(self.y - oy) < 1e-6

    def __ne__(self, o):
        r = self.__eq__(o)
        return r if r is NotImplemented else not r

    __hash__ = None

    def __bool__(self):
        return self.x != 0 or self.y != 0

    def __repr__(self):
        return f"Vector2({self.x:g}, {self.y:g})"

    __str__ = lambda s: f"[{s.x:g}, {s.y:g}]"

    def copy(self):
        return Vector2(self.x, self.y)

    def update(self, x=0.0, y=None):
        v = Vector2(x, y)
        self.x, self.y = v.x, v.y

    def length(self):
        return _math.hypot(self.x, self.y)

    magnitude = length

    def length_squared(self):
        return self.x * self.x + self.y * self.y

    magnitude_squared = length_squared

    def normalize(self):
        n = self.length()
        if n == 0:
            raise ValueError("Can't normalize Vector of length zero")
        return Vector2(self.x / n, self.y / n)

    def normalize_ip(self):
        v = self.normalize()
        self.x, self.y = v.x, v.y

    def is_normalized(self):
        return abs(self.length() - 1) < 1e-6

    def scale_to_length(self, value):
        n = self.length()
        if n == 0:
            raise ValueError("Cannot scale a vector with zero length")
        self.x, self.y = self.x / n * value, self.y / n * value

    def clamp_magnitude(self, max_length):
        n = self.length()
        if n > max_length and n > 0:
            return Vector2(self.x / n * max_length, self.y / n * max_length)
        return self.copy()

    def distance_to(self, o):
        ox, oy = self._o(o)
        return _math.hypot(self.x - ox, self.y - oy)

    def distance_squared_to(self, o):
        ox, oy = self._o(o)
        return (self.x - ox) ** 2 + (self.y - oy) ** 2

    def dot(self, o):
        ox, oy = self._o(o)
        return self.x * ox + self.y * oy

    def lerp(self, o, t):
        if not 0 <= t <= 1:
            raise ValueError("value must be between 0 and 1")
        ox, oy = self._o(o)
        return Vector2(self.x + (ox - self.x) * t, self.y + (oy - self.y) * t)

    def move_towards(self, target, max_distance):
        tx, ty = self._o(target)
        d = Vector2(tx - self.x, ty - self.y)
        n = d.length()
        if n <= max_distance or n == 0:
            return Vector2(tx, ty)
        return self + d / n * max_distance

    def rotate(self, angle):
        r = _math.radians(angle)
        c, s = _math.cos(r), _math.sin(r)
        return Vector2(self.x * c - self.y * s, self.x * s + self.y * c)

    def angle_to(self, o):
        ox, oy = self._o(o)
        return _math.degrees(_math.atan2(oy, ox) - _math.atan2(self.y, self.x))

    def as_polar(self):
        return self.length(), _math.degrees(_math.atan2(self.y, self.x))

    @classmethod
    def from_polar(cls, polar):
        r, phi = polar
        return cls(r * _math.cos(_math.radians(phi)), r * _math.sin(_math.radians(phi)))


math = _types.ModuleType("pygame.math")
math.Vector2 = Vector2


# ---------------------------------------------------------------- Rect
class Rect:
    __slots__ = ("x", "y", "w", "h")

    def __init__(self, *args):
        if len(args) == 1:
            a = args[0]
            if isinstance(a, Rect):
                args = (a.x, a.y, a.w, a.h)
            elif hasattr(a, "rect"):
                r = a.rect() if callable(a.rect) else a.rect
                args = (r.x, r.y, r.w, r.h)
            else:
                args = tuple(a)
        if len(args) == 2:
            (x, y), (w, h) = args
        elif len(args) == 4:
            x, y, w, h = args
        else:
            raise TypeError("Argument must be rect style object")
        object.__setattr__(self, "x", int(x))
        object.__setattr__(self, "y", int(y))
        object.__setattr__(self, "w", int(w))
        object.__setattr__(self, "h", int(h))

    def __setattr__(self, name, value):
        if name in ("x", "y", "w", "h"):
            object.__setattr__(self, name, int(value))
        else:
            prop = getattr(type(self), name, None)
            if isinstance(prop, property) and prop.fset:
                prop.fset(self, value)
            else:
                raise AttributeError(f"'pygame.rect.Rect' object has no attribute '{name}'")

    def _set(self, x=None, y=None):
        if x is not None:
            object.__setattr__(self, "x", int(x))
        if y is not None:
            object.__setattr__(self, "y", int(y))

    width = property(lambda s: s.w, lambda s, v: object.__setattr__(s, "w", int(v)))
    height = property(lambda s: s.h, lambda s, v: object.__setattr__(s, "h", int(v)))
    left = property(lambda s: s.x, lambda s, v: s._set(x=v))
    top = property(lambda s: s.y, lambda s, v: s._set(y=v))
    right = property(lambda s: s.x + s.w, lambda s, v: s._set(x=int(v) - s.w))
    bottom = property(lambda s: s.y + s.h, lambda s, v: s._set(y=int(v) - s.h))
    centerx = property(lambda s: s.x + s.w // 2, lambda s, v: s._set(x=int(v) - s.w // 2))
    centery = property(lambda s: s.y + s.h // 2, lambda s, v: s._set(y=int(v) - s.h // 2))
    center = property(lambda s: (s.centerx, s.centery), lambda s, v: (setattr(s, "centerx", v[0]), setattr(s, "centery", v[1])))
    topleft = property(lambda s: (s.x, s.y), lambda s, v: s._set(v[0], v[1]))
    topright = property(lambda s: (s.right, s.y), lambda s, v: (setattr(s, "right", v[0]), s._set(y=v[1])))
    bottomleft = property(lambda s: (s.x, s.bottom), lambda s, v: (s._set(x=v[0]), setattr(s, "bottom", v[1])))
    bottomright = property(lambda s: (s.right, s.bottom), lambda s, v: (setattr(s, "right", v[0]), setattr(s, "bottom", v[1])))
    midtop = property(lambda s: (s.centerx, s.y), lambda s, v: (setattr(s, "centerx", v[0]), s._set(y=v[1])))
    midbottom = property(lambda s: (s.centerx, s.bottom), lambda s, v: (setattr(s, "centerx", v[0]), setattr(s, "bottom", v[1])))
    midleft = property(lambda s: (s.x, s.centery), lambda s, v: (s._set(x=v[0]), setattr(s, "centery", v[1])))
    midright = property(lambda s: (s.right, s.centery), lambda s, v: (setattr(s, "right", v[0]), setattr(s, "centery", v[1])))
    size = property(lambda s: (s.w, s.h), lambda s, v: (setattr(s, "w", v[0]), setattr(s, "h", v[1])))

    def __iter__(self):
        return iter((self.x, self.y, self.w, self.h))

    def __len__(self):
        return 4

    def __getitem__(self, i):
        return (self.x, self.y, self.w, self.h)[i]

    def __eq__(self, o):
        try:
            return tuple(self) == tuple(Rect(o))
        except (TypeError, ValueError):
            return NotImplemented

    __hash__ = None

    def __bool__(self):
        return self.w != 0 and self.h != 0

    def __repr__(self):
        return f"<rect({self.x}, {self.y}, {self.w}, {self.h})>"

    def copy(self):
        return Rect(self.x, self.y, self.w, self.h)

    def move(self, x, y=None):
        if y is None:
            x, y = x
        return Rect(self.x + x, self.y + y, self.w, self.h)

    def move_ip(self, x, y=None):
        if y is None:
            x, y = x
        self._set(self.x + x, self.y + y)

    def inflate(self, x, y=None):
        if y is None:
            x, y = x
        return Rect(self.x - int(x) // 2, self.y - int(y) // 2, self.w + int(x), self.h + int(y))

    def inflate_ip(self, x, y=None):
        r = self.inflate(x, y)
        self._set(r.x, r.y)
        self.w, self.h = r.w, r.h

    def clamp(self, other):
        r = self.copy()
        r.clamp_ip(other)
        return r

    def clamp_ip(self, other):
        o = Rect(other)
        x = o.centerx - self.w // 2 if self.w >= o.w else min(max(self.x, o.x), o.right - self.w)
        y = o.centery - self.h // 2 if self.h >= o.h else min(max(self.y, o.y), o.bottom - self.h)
        self._set(x, y)

    def contains(self, other):
        o = Rect(other)
        return self.x <= o.x and self.y <= o.y and o.right <= self.right and o.bottom <= self.bottom

    def collidepoint(self, x, y=None):
        if y is None:
            x, y = x
        return self.x <= x < self.right and self.y <= y < self.bottom

    def colliderect(self, *other):
        o = Rect(*other)
        return self.x < o.right and o.x < self.right and self.y < o.bottom and o.y < self.bottom and bool(self) and bool(o)

    def collidelist(self, rects):
        for i, r in enumerate(rects):
            if self.colliderect(r):
                return i
        return -1

    def collidelistall(self, rects):
        return [i for i, r in enumerate(rects) if self.colliderect(r)]

    def union(self, other):
        o = Rect(other)
        x, y = min(self.x, o.x), min(self.y, o.y)
        return Rect(x, y, max(self.right, o.right) - x, max(self.bottom, o.bottom) - y)


FRect = Rect


# ---------------------------------------------------------------- Surface and drawing
class Surface:
    def __init__(self, size, flags=0, depth=32):
        w, h = size
        self._w, self._h = int(w), int(h)
        self.flags = flags
        self.fill_color = Color(0, 0, 0)
        self.log = []                      # drawing calls since the last fill(): (kind, color or source, Rect)
        self.colorkey = None
        self.alpha = None

    def get_width(self):
        return self._w

    def get_height(self):
        return self._h

    def get_size(self):
        return (self._w, self._h)

    def get_rect(self, **kwargs):
        r = Rect(0, 0, self._w, self._h)
        for k, v in kwargs.items():
            setattr(r, k, v)
        return r

    def fill(self, color, rect=None, special_flags=0):
        if rect is None:
            self.fill_color = _color(color)
            self.log = []
            return self.get_rect()
        r = Rect(rect)
        self.log.append(("rect", _color(color), r))
        return r

    def blit(self, source, dest, area=None, special_flags=0):
        if isinstance(dest, Rect):
            r = Rect(dest.x, dest.y, source.get_width(), source.get_height())
        else:
            r = Rect(int(dest[0]), int(dest[1]), source.get_width(), source.get_height())
        self.log.append(("blit", source, r))
        return r

    def convert(self, *a):
        return self

    def convert_alpha(self, *a):
        return self

    def copy(self):
        s = Surface((self._w, self._h), self.flags)
        s.fill_color = self.fill_color
        return s

    def set_colorkey(self, color, flags=0):
        self.colorkey = color

    def set_alpha(self, value, flags=0):
        self.alpha = value

    def get_at(self, pos):
        return self.fill_color

    def __repr__(self):
        return f"<Surface({self._w}x{self._h}x32)>"


draw = _types.ModuleType("pygame.draw")


def _draw_rect(surface, color, rect, width=0, border_radius=0, **kw):
    r = Rect(rect)
    surface.log.append(("rect", _color(color), r))
    return r


def _draw_circle(surface, color, center, radius, width=0, **kw):
    cx, cy = center
    r = Rect(int(cx - radius), int(cy - radius), int(radius * 2), int(radius * 2))
    surface.log.append(("circle", _color(color), r))
    return r


def _draw_line(surface, color, start, end, width=1):
    x1, y1 = start
    x2, y2 = end
    r = Rect(int(min(x1, x2)), int(min(y1, y2)), int(abs(x2 - x1)) + 1, int(abs(y2 - y1)) + 1)
    surface.log.append(("line", _color(color), r))
    return r


def _draw_polygon(surface, color, points, width=0):
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    r = Rect(int(min(xs)), int(min(ys)), int(max(xs) - min(xs)) + 1, int(max(ys) - min(ys)) + 1)
    surface.log.append(("polygon", _color(color), r))
    return r


def _draw_ellipse(surface, color, rect, width=0):
    r = Rect(rect)
    surface.log.append(("ellipse", _color(color), r))
    return r


draw.rect = _draw_rect
draw.circle = _draw_circle
draw.line = _draw_line
draw.polygon = _draw_polygon
draw.ellipse = _draw_ellipse

display = _types.ModuleType("pygame.display")


def _set_mode(size=(0, 0), flags=0, depth=0, display=0, vsync=0):
    w, h = size
    if not w or not h:
        w, h = 800, 600
    _sim.screen = Surface((w, h))
    return _sim.screen


def _flip():
    if _sim.screen is None:
        raise error("video system not initialized")


display.set_mode = _set_mode
display.get_surface = lambda: _sim.screen
display.flip = _flip
display.update = lambda *a: _flip()
display.set_caption = lambda title, icontitle=None: setattr(_sim, "caption", title)
display.get_caption = lambda: (_sim.caption, _sim.caption)
display.init = lambda: None
display.quit = lambda: None

# ---------------------------------------------------------------- fonts, images, sound
font = _types.ModuleType("pygame.font")


class _Font:
    def __init__(self, name=None, size=12):
        self.size_px = int(size)

    def render(self, text, antialias, color, background=None):
        s = Surface((max(1, int(len(str(text)) * self.size_px * 0.5)), self.size_px))
        s.text = str(text)
        s.text_color = _color(color)
        return s

    def size(self, text):
        return (int(len(str(text)) * self.size_px * 0.5), self.size_px)

    def get_height(self):
        return self.size_px


font.Font = _Font
font.SysFont = lambda name, size, bold=False, italic=False: _Font(None, size)
font.init = lambda: None
font.get_init = lambda: True

image = _types.ModuleType("pygame.image")


def _image_load(path, namehint=""):
    raise FileNotFoundError(f"No file '{path}' found in working directory. (CodeForge's simulated pygame has no image "
                            "files: draw shapes or use a Surface instead. On your computer, image.load works normally.)")


image.load = _image_load

mixer = _types.ModuleType("pygame.mixer")


class _Sound:
    def __init__(self, file=None, **kw):
        self.plays = 0

    def play(self, loops=0, maxtime=0, fade_ms=0):
        self.plays += 1

    def stop(self):
        pass

    def set_volume(self, v):
        pass


mixer.Sound = _Sound
mixer.init = lambda *a, **k: None
mixer.music = _types.SimpleNamespace(load=lambda *a: None, play=lambda *a, **k: None, stop=lambda: None, set_volume=lambda v: None)

transform = _types.ModuleType("pygame.transform")
transform.scale = lambda surface, size, dest=None: Surface(size)
transform.flip = lambda surface, flip_x, flip_y: surface.copy()
transform.rotate = lambda surface, angle: surface.copy()

# ---------------------------------------------------------------- events, keys, mouse, time
event = _types.ModuleType("pygame.event")


class Event:
    def __init__(self, type, dict=None, **attrs):
        self.type = type
        if dict:
            attrs = {**dict, **attrs}
        self.__dict__.update(attrs)

    @property
    def dict(self):
        return {k: v for k, v in self.__dict__.items() if k != "type"}

    def __repr__(self):
        return f"<Event({self.type}-{event_name(self.type)} {self.dict})>"


def event_name(t):
    return {QUIT: "Quit", KEYDOWN: "KeyDown", KEYUP: "KeyUp", MOUSEBUTTONDOWN: "MouseButtonDown",
            MOUSEBUTTONUP: "MouseButtonUp", MOUSEMOTION: "MouseMotion"}.get(t, "UserEvent" if t >= USEREVENT else "Unknown")


_user_events = [USEREVENT]


def _custom_type():
    _user_events[0] += 1
    return _user_events[0] - 1


def _get(eventtype=None, pump=True, exclude=None):
    _sim.frames += 1
    for action, key in _sim.script.pop(_sim.frames, []):
        _sim.press(key) if action == "press" else _sim.release(key)
    if _sim.frames > _sim.max_frames and not _sim.quit_sent:
        _sim.quit_sent = True
        print(f"[CodeForge] The simulated game ran for {_sim.max_frames} frames, so it closed the window (QUIT).",
              file=_sys.stderr)
        _sim.queue.append(Event(QUIT))
    if eventtype is None:
        out, _sim.queue = _sim.queue, []
        return out
    types_ = eventtype if isinstance(eventtype, (list, tuple, set)) else [eventtype]
    out = [e for e in _sim.queue if e.type in types_]
    _sim.queue = [e for e in _sim.queue if e.type not in types_]
    return out


def _post(e):
    _sim.queue.append(e)
    return True


event.Event = Event
event.EventType = Event
event.get = _get
event.post = _post
event.poll = lambda: _sim.queue.pop(0) if _sim.queue else Event(0)
event.pump = lambda: None
event.clear = lambda *a: _sim.queue.clear()
event.custom_type = _custom_type
event.event_name = event_name
event.set_grab = lambda *a: None

key = _types.ModuleType("pygame.key")


class ScancodeWrapper(tuple):
    """What key.get_pressed() returns: index it with a K_ constant."""

    def __new__(cls, held):
        obj = super().__new__(cls, ())
        obj._held = frozenset(held)
        return obj

    def __getitem__(self, k):
        return k in self._held

    def __len__(self):
        return 512


key.get_pressed = lambda: ScancodeWrapper(_sim.held)
key.name = lambda k, use_compat=True: _KEY_NAMES.get(k, chr(k) if 32 <= k < 127 else "unknown key")
key.set_repeat = lambda *a: None
key.ScancodeWrapper = ScancodeWrapper

mouse = _types.ModuleType("pygame.mouse")
mouse.get_pos = lambda: _sim.mouse
mouse.get_pressed = lambda num_buttons=3: tuple(_sim.mouse_buttons[:num_buttons])
mouse.set_visible = lambda v: None

time = _types.ModuleType("pygame.time")


class Clock:
    """Doesn't sleep: each tick() moves simulated time forward by one frame."""

    def __init__(self):
        self._last = 0
        self._fps = 0.0

    def tick(self, framerate=0):
        ms = int(round(1000 / framerate)) if framerate else 16
        _sim.advance(ms)
        self._last = ms
        self._fps = 1000 / ms
        return ms

    tick_busy_loop = tick

    def get_time(self):
        return self._last

    def get_fps(self):
        return self._fps


time.Clock = Clock
time.get_ticks = lambda: _sim.ticks
time.wait = lambda ms: (_sim.advance(ms), ms)[1]
time.delay = time.wait


def _set_timer(ev, millis, loops=0):
    pass


time.set_timer = _set_timer

# ---------------------------------------------------------------- sprites
sprite = _types.ModuleType("pygame.sprite")


class Sprite:
    def __init__(self, *groups):
        self.__g = {}
        if groups:
            self.add(*groups)

    def _groups_dict(self):
        try:
            return self.__g
        except AttributeError as e:
            raise AttributeError("This Sprite was not initialised: call super().__init__() in your sprite's __init__ "
                                 "before using it.") from e

    def add(self, *groups):
        for g in groups:
            if hasattr(g, "_spritegroup"):
                if g not in self._groups_dict():
                    g.add_internal(self)
                    self.add_internal(g)
            else:
                self.add(*g)

    def remove(self, *groups):
        for g in groups:
            if hasattr(g, "_spritegroup"):
                if g in self._groups_dict():
                    g.remove_internal(self)
                    self.remove_internal(g)
            else:
                self.remove(*g)

    def add_internal(self, group):
        self._groups_dict()[group] = 0

    def remove_internal(self, group):
        del self._groups_dict()[group]

    def update(self, *args, **kwargs):
        pass

    def kill(self):
        for g in list(self._groups_dict()):
            g.remove_internal(self)
        self._groups_dict().clear()

    def groups(self):
        return list(self._groups_dict())

    def alive(self):
        return bool(self._groups_dict())

    def __repr__(self):
        return f"<{type(self).__name__} Sprite(in {len(self._groups_dict())} groups)>"


class Group:
    _spritegroup = True

    def __init__(self, *sprites):
        self.spritedict = {}
        self.add(*sprites)

    def sprites(self):
        return list(self.spritedict)

    def add_internal(self, s):
        self.spritedict[s] = None

    def remove_internal(self, s):
        self.spritedict.pop(s, None)

    def has_internal(self, s):
        return s in self.spritedict

    def copy(self):
        return type(self)(*self.sprites())

    def __iter__(self):
        return iter(self.sprites())

    def __contains__(self, s):
        return s in self.spritedict

    def __len__(self):
        return len(self.spritedict)

    def __bool__(self):
        return bool(self.spritedict)

    def __repr__(self):
        return f"<{type(self).__name__}({len(self)} sprites)>"

    def add(self, *sprites):
        for s in sprites:
            if isinstance(s, Sprite):
                if not self.has_internal(s):
                    self.add_internal(s)
                    s.add_internal(self)
            else:
                self.add(*s)

    def remove(self, *sprites):
        for s in sprites:
            if isinstance(s, Sprite):
                if self.has_internal(s):
                    self.remove_internal(s)
                    s.remove_internal(self)
            else:
                self.remove(*s)

    def has(self, *sprites):
        return all(s in self for s in sprites) if sprites else False

    def update(self, *args, **kwargs):
        for s in self.sprites():
            s.update(*args, **kwargs)

    def draw(self, surface):
        for s in self.sprites():
            surface.blit(s.image, s.rect)
        return []

    def empty(self):
        for s in self.sprites():
            self.remove_internal(s)
            s.remove_internal(self)


class GroupSingle(Group):
    def add_internal(self, s):
        for old in self.sprites():
            self.remove_internal(old)
            old.remove_internal(self)
        super().add_internal(s)

    @property
    def sprite(self):
        s = self.sprites()
        return s[0] if s else None


def collide_rect(left, right):
    return left.rect.colliderect(right.rect)


def collide_circle(left, right):
    def radius(s):
        return getattr(s, "radius", None) or _math.hypot(s.rect.w, s.rect.h) / 2
    lx, ly = left.rect.center
    rx, ry = right.rect.center
    return (lx - rx) ** 2 + (ly - ry) ** 2 <= (radius(left) + radius(right)) ** 2


def spritecollide(sprite_, group, dokill, collided=None):
    test = collided or collide_rect
    hits = [s for s in group.sprites() if test(sprite_, s)]
    if dokill:
        for s in hits:
            s.kill()
    return hits


def spritecollideany(sprite_, group, collided=None):
    test = collided or collide_rect
    for s in group.sprites():
        if test(sprite_, s):
            return s
    return None


def groupcollide(groupa, groupb, dokilla, dokillb, collided=None):
    out = {}
    for s in groupa.sprites():
        hits = spritecollide(s, groupb, dokillb, collided)
        if hits:
            out[s] = hits
            if dokilla:
                s.kill()
    return out


for _n in ("Sprite", "Group", "GroupSingle", "collide_rect", "collide_circle", "spritecollide", "spritecollideany",
           "groupcollide"):
    setattr(sprite, _n, globals()[_n])
sprite.RenderUpdates = Group
sprite.LayeredUpdates = Group

# ---------------------------------------------------------------- submodules
locals = _types.ModuleType("pygame.locals")
for _n, _v in list(globals().items()):
    if _n.isupper() and isinstance(_v, int):
        setattr(locals, _n, _v)
locals.Rect = Rect
locals.Color = Color

for _name, _mod in (("math", math), ("draw", draw), ("display", display), ("font", font), ("image", image),
                    ("mixer", mixer), ("transform", transform), ("event", event), ("key", key), ("mouse", mouse),
                    ("time", time), ("sprite", sprite), ("locals", locals)):
    _sys.modules["pygame." + _name] = _mod
rect = _types.ModuleType("pygame.rect")
rect.Rect = Rect
_sys.modules["pygame.rect"] = rect
