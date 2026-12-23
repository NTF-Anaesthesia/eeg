// Unit tests for presenter keyboard shortcut matching, speed cycling, and editable-element guards.
// Run: node --test eeg/test/shortcuts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../shortcuts.js', import.meta.url), 'utf8');
const host = {};
new Function('globalThis', src)(host);
const shortcuts = host.EEGShortcuts;

test('matchShortcut recognises Space, B, I, E, S, and ? (case-insensitive)', () => {
  assert.equal(shortcuts.matchShortcut({ code: 'Space', key: ' ' }), 'space');
  assert.equal(shortcuts.matchShortcut({ key: ' ' }), 'space');
  assert.equal(shortcuts.matchShortcut({ key: 'b' }), 'blind');
  assert.equal(shortcuts.matchShortcut({ key: 'B', shiftKey: true }), 'blind');
  assert.equal(shortcuts.matchShortcut({ key: 'i' }), 'induce');
  assert.equal(shortcuts.matchShortcut({ key: 'I', shiftKey: true }), 'induce');
  assert.equal(shortcuts.matchShortcut({ key: 'e' }), 'emerge');
  assert.equal(shortcuts.matchShortcut({ key: 'E', shiftKey: true }), 'emerge');
  assert.equal(shortcuts.matchShortcut({ key: 's' }), 'speed');
  assert.equal(shortcuts.matchShortcut({ key: 'S', shiftKey: true }), 'speed');
  assert.equal(shortcuts.matchShortcut({ key: '?', shiftKey: true }), 'help');
  assert.equal(shortcuts.matchShortcut({ key: '?' }), 'help');
});

test('matchShortcut ignores Ctrl/Cmd/Alt modifiers, repeats, IME composition, and other keys', () => {
  for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
    assert.equal(shortcuts.matchShortcut({ key: 'b', [mod]: true }), null, `ignores ${mod}+b`);
    assert.equal(shortcuts.matchShortcut({ code: 'Space', key: ' ', [mod]: true }), null, `ignores ${mod}+Space`);
    assert.equal(shortcuts.matchShortcut({ key: '?', shiftKey: true, [mod]: true }), null, `ignores ${mod}+?`);
  }
  assert.equal(shortcuts.matchShortcut({ key: 'b', repeat: true }), null);
  assert.equal(shortcuts.matchShortcut({ code: 'Space', key: ' ', repeat: true }), null);
  assert.equal(shortcuts.matchShortcut({ code: 'Space', key: ' ', repeat: true }, { allowRepeat: true }), 'space');
  assert.equal(shortcuts.matchShortcut({ key: 'b', repeat: true }, { allowRepeat: true }), 'blind');
  for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
    assert.equal(shortcuts.matchShortcut({ code: 'Space', key: ' ', repeat: true, [mod]: true }, { allowRepeat: true }), null, `ignores ${mod}+repeat Space`);
  }
  assert.equal(shortcuts.matchShortcut({ code: 'Space', key: ' ', repeat: true, defaultPrevented: true }, { allowRepeat: true }), null);
  assert.equal(shortcuts.matchShortcut({ code: 'Space', key: ' ', repeat: true, isComposing: true }, { allowRepeat: true }), null);
  assert.equal(shortcuts.matchShortcut({ key: 'b', isComposing: true }), null);
  assert.equal(shortcuts.matchShortcut({ key: 'b', keyCode: 229 }), null);
  assert.equal(shortcuts.matchShortcut({ key: 'b', defaultPrevented: true }), null);
  for (const k of ['a', 'x', 'Enter', 'Escape', 'ArrowRight', 'Tab', '/']) {
    assert.equal(shortcuts.matchShortcut({ key: k }), null, `ignores ${k}`);
  }
});

test('nextSpeed cycles main and workshop speed ladders and wraps around', () => {
  assert.deepEqual(
    [1, 2, 5, 10].map(s => shortcuts.nextSpeed(s, shortcuts.MAIN_SPEEDS)),
    [2, 5, 10, 1]
  );
  assert.deepEqual(
    [1, 3, 5, 10, 30, 60].map(s => shortcuts.nextSpeed(s, shortcuts.WORKSHOP_SPEEDS)),
    [3, 5, 10, 30, 60, 1]
  );
  // Intermediate or out-of-range values advance to the next higher step or wrap to the start
  assert.equal(shortcuts.nextSpeed(4, shortcuts.MAIN_SPEEDS), 5);
  assert.equal(shortcuts.nextSpeed(9, shortcuts.MAIN_SPEEDS), 10);
  assert.equal(shortcuts.nextSpeed(12, shortcuts.MAIN_SPEEDS), 1);
  assert.equal(shortcuts.nextSpeed(2, shortcuts.WORKSHOP_SPEEDS), 3);
  assert.equal(shortcuts.nextSpeed(100, shortcuts.WORKSHOP_SPEEDS), 1);
});

test('isEditableElement detects input, textarea, select, and contenteditable elements', () => {
  assert.equal(shortcuts.isEditableElement(null), false);
  assert.equal(shortcuts.isEditableElement({ nodeType: 3 }), false);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'INPUT' }), true);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'TEXTAREA' }), true);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'SELECT' }), true);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'DIV', getAttribute: a => (a === 'contenteditable' ? 'true' : null) }), true);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'DIV', getAttribute: a => (a === 'contenteditable' ? '' : null) }), true);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'SPAN', closest: () => ({ tagName: 'DIV' }) }), true);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'BUTTON', isContentEditable: false, getAttribute: () => null, closest: () => null }), false);
  assert.equal(shortcuts.isEditableElement({ nodeType: 1, tagName: 'BODY', isContentEditable: false, getAttribute: () => null, closest: () => null }), false);
});
