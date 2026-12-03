import assert from "node:assert/strict";
import { test } from "node:test";
import fc from "fast-check";
import {
  DEFAULTS,
  LIMITS,
  PANE,
  SPLIT_ATTR,
  TERMINAL_ATTR,
  decodeSettings,
  encodeSettings,
  migrateLegacyPadding,
  needsObserver,
  parseHexColor,
  parseWhole,
  settingsCss,
  toDraft,
  validateDraft,
  type Settings,
} from "../client/model.ts";

const whole = (min: number, max: number) => fc.integer({ min, max });
const hex6 = fc
  .array(fc.constantFrom(..."0123456789abcdef"), { minLength: 6, maxLength: 6 })
  .map((cs) => `#${cs.join("")}`);

const validSettings: fc.Arbitrary<Settings> = fc.record({
  paddingVertical: whole(LIMITS.padding.min, LIMITS.padding.max),
  paddingHorizontal: whole(LIMITS.padding.min, LIMITS.padding.max),
  highlightEnabled: fc.boolean(),
  highlightColor: fc.constantFrom("accent", "text", "custom"),
  highlightCustomColor: hex6,
  highlightOpacity: whole(LIMITS.highlightOpacity.min, LIMITS.highlightOpacity.max),
  animation: fc.constantFrom("fade", "none"),
  inactiveOpacity: whole(LIMITS.inactiveOpacity.min, LIMITS.inactiveOpacity.max),
  scope: fc.constantFrom("all", "terminal"),
});

const plain = <T extends object>(value: T): T => ({ ...value });

test("encode then decode returns the same settings", () => {
  fc.assert(
    fc.property(validSettings, (s) => {
      assert.deepEqual(decodeSettings(encodeSettings(s)), plain(s));
    }),
  );
});

test("decode never throws and always yields valid settings", () => {
  fc.assert(
    fc.property(fc.oneof(fc.string(), fc.json(), fc.constant(null)), (raw) => {
      const s = decodeSettings(raw);
      // A valid result survives another round trip unchanged.
      assert.deepEqual(decodeSettings(encodeSettings(s)), s);
    }),
  );
});

test("decode keeps valid fields and defaults the invalid ones", () => {
  const s = decodeSettings(
    JSON.stringify({ paddingVertical: 3, paddingHorizontal: 99, scope: "terminal", animation: "spin" }),
  );
  assert.equal(s.paddingVertical, 3);
  assert.equal(s.paddingHorizontal, DEFAULTS.paddingHorizontal);
  assert.equal(s.scope, "terminal");
  assert.equal(s.animation, DEFAULTS.animation);
});

test("legacy padding migrates; everything else takes defaults", () => {
  assert.deepEqual(migrateLegacyPadding('{"vertical":4,"horizontal":20}'), {
    ...DEFAULTS,
    paddingVertical: 4,
    paddingHorizontal: 20,
  });
  assert.equal(migrateLegacyPadding(null), null);
  assert.equal(migrateLegacyPadding("nope"), null);
});

test("parseWhole accepts exactly the whole numbers in range", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: -500, max: 500 }),
      whole(0, 50),
      whole(0, 100),
      fc.constantFrom("", " "),
      (n, min, span, pad) => {
        const max = min + span;
        const result = parseWhole(`${pad}${n}${pad}`, min, max);
        assert.equal(result.ok, n >= min && n <= max);
        if (result.ok) assert.equal(result.value, n);
      },
    ),
  );
  for (const text of ["", "1.5", "1e2", "abc", "-0", "0x1"]) {
    assert.equal(parseWhole(text, 0, 100).ok, false, text);
  }
});

test("parseHexColor normalizes short, uppercase, and #-less forms", () => {
  assert.deepEqual(parseHexColor("#ABC"), { ok: true, value: "#aabbcc" });
  assert.deepEqual(parseHexColor(" 2F8FA6 "), { ok: true, value: "#2f8fa6" });
  for (const text of ["", "#12", "#12345", "#ggg", "red", "#1234567"]) {
    assert.equal(parseHexColor(text).ok, false, text);
  }
  fc.assert(
    fc.property(hex6, (h) => {
      assert.deepEqual(parseHexColor(h.toUpperCase()), { ok: true, value: h });
    }),
  );
});

test("a draft made from valid settings validates back to them", () => {
  fc.assert(
    fc.property(validSettings, (s) => {
      const result = validateDraft(toDraft(s), DEFAULTS);
      assert.ok(result.ok);
      assert.deepEqual(result.settings, plain(s));
    }),
  );
});

test("validateDraft reports every bad field and ignores an unused custom color", () => {
  const draft = { ...toDraft(DEFAULTS), paddingVertical: "x", inactiveOpacity: "10" };
  const result = validateDraft(draft, DEFAULTS);
  assert.ok(!result.ok);
  assert.deepEqual(Object.keys(result.errors).sort(), ["inactiveOpacity", "paddingVertical"]);

  const unused = validateDraft({ ...toDraft(DEFAULTS), highlightCustomColor: "nope" }, DEFAULTS);
  assert.ok(unused.ok);
  assert.equal(unused.settings.highlightCustomColor, DEFAULTS.highlightCustomColor);

  const used = validateDraft(
    { ...toDraft(DEFAULTS), highlightColor: "custom", highlightCustomColor: "nope" },
    DEFAULTS,
  );
  assert.ok(!used.ok);
  assert.ok("highlightCustomColor" in used.errors);
});

test("defaults only pad terminals and need no observer", () => {
  assert.equal(settingsCss(DEFAULTS), ".xterm { padding: 6px 10px !important; }");
  assert.equal(needsObserver(DEFAULTS), false);
});

test("pane effects are gated on a split workspace and follow scope", () => {
  fc.assert(
    fc.property(validSettings, (s) => {
      const css = settingsCss(s);
      assert.equal(needsObserver(s), s.highlightEnabled || s.inactiveOpacity < 100);
      assert.equal(css.includes("::after"), s.highlightEnabled);
      assert.equal(css.includes(":not(:focus-within)"), s.inactiveOpacity < 100);
      assert.equal(css.includes("transition"), needsObserver(s) && s.animation === "fade");
      // Every pane rule requires the split marker.
      for (const line of css.split("\n").filter((l) => l.includes(PANE))) {
        assert.ok(line.startsWith(`html[${SPLIT_ATTR}]`), line);
        assert.equal(line.includes(`[${TERMINAL_ATTR}]`), s.scope === "terminal", line);
      }
    }),
  );
});

test("highlight color maps to theme variables or the custom hex", () => {
  const on = { ...DEFAULTS, highlightEnabled: true };
  assert.match(settingsCss({ ...on, highlightColor: "accent" }), /var\(--colors-accent\)/);
  assert.match(settingsCss({ ...on, highlightColor: "text" }), /var\(--colors-foreground\)/);
  assert.match(
    settingsCss({ ...on, highlightColor: "custom", highlightCustomColor: "#123456" }),
    /solid #123456/,
  );
  assert.match(settingsCss({ ...on, highlightOpacity: 60 }), /opacity: 0\.6;/);
});
