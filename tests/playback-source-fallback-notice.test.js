'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../public/js/modules/05-playback/11-provider-fallback.js'), 'utf8');
const from = source.indexOf('var sourceFallbackNoticeTimer');
const until = source.indexOf('function normalizeMatchText', from);
assert.ok(from >= 0 && until > from, 'missing real notification functions');

class FakeElement {
  constructor() {
    this.children = [];
    this.parentNode = null;
    this.classes = new Set();
    this.classList = {
      add: value => this.classes.add(value),
      remove: value => this.classes.delete(value),
      contains: value => this.classes.has(value)
    };
  }
  get firstChild() { return this.children[0]; }
  get lastElementChild() { return this.children.at(-1); }
  setAttribute(name, value) { this[name] = value; }
  appendChild(node) { this.insertBefore(node, null); }
  insertBefore(node, anchor) {
    const index = anchor ? this.children.indexOf(anchor) : this.children.length;
    assert.ok(index >= 0);
    this.children.splice(index, 0, node);
    node.parentNode = this;
  }
  removeChild(node) {
    const index = this.children.indexOf(node);
    assert.ok(index >= 0);
    this.children.splice(index, 1);
    node.parentNode = null;
  }
  remove() { this.parentNode?.removeChild(this); }
}
const body = new FakeElement();
const document = {
  body,
  createElement: () => new FakeElement(),
  getElementById: id => body.children.find(node => node.id === id)
};
let sequence = 0;
let scheduleCallCount = 0;
const timers = new Map();
const context = vm.createContext({
  document,
  requestAnimationFrame: fn => fn(),
  setTimeout(fn, ms) {
    if (++scheduleCallCount > 64) throw new Error('Guard stopped unbounded timer scheduling');
    const id = ++sequence;
    timers.set(id, {fn, ms});
    return id;
  },
  clearTimeout: id => timers.delete(id)
});
vm.runInContext(source.slice(from, until), context);
const advance = ms => {
  for (const [id, timer] of timers) {
    if (timer.ms !== ms) continue;
    timers.delete(id);
    timer.fn();
  }
};
for (let i = 0; i < 5; i++) context.showSourceFallbackNotice('Notice ' + i, 'Body');
const stack = document.getElementById('source-fallback-stack');
assert.deepEqual(stack.children.map(card => card.firstChild.firstChild.textContent),
  ['Notice 4', 'Notice 3', 'Notice 2', 'Notice 1'], 'only the four newest notices remain');
assert.equal(timers.size, 4, 'overflow clears the timer for the removed notice');
const newest = stack.firstChild;
const close = newest.firstChild.children[1];
close.onclick();
const firstCloseTimerCount = timers.size;
close.onclick();
assert.equal(timers.size, firstCloseTimerCount, 'closing twice should reuse one leave timer');
assert.ok(newest.classList.contains('leaving'));
advance(260);
assert.equal(newest.parentNode, null);
const expelled = stack.lastElementChild;
expelled.firstChild.children[1].onclick();
context.showSourceFallbackNotice('Notice 5', 'Body');
assert.equal(expelled.parentNode, stack);
context.showSourceFallbackNotice('Notice 6', 'Body');
assert.equal(expelled.parentNode, null, 'overflow can evict an already leaving card');
assert.equal(timers.size, 4, 'overflow also clears the leaving timer');
advance(5600);
assert.ok(stack.children.every(card => card.classList.contains('leaving')), 'expired cards leave with the animation');
context.closeSourceFallbackNotice();
assert.equal(timers.size, 4, 'clearing expired cards does not requeue departure');
advance(260);
assert.equal(stack.children.length, 0);
assert.equal(timers.size, 0);
console.log('Five quick notices, manual close and clearing all notices passed.');
