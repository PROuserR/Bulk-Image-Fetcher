import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeDragBox,
  rectsIntersect,
  hasExceededDragThreshold,
  computeAutoScrollDelta,
  resolveMarqueeModifier,
  applyMarqueeSelection,
  applyExplorerClickSelection,
  applySelectAllMatching,
  shouldAllowMarqueeStart,
} from './marqueeSelectionLogic.ts';

test('normalizeDragBox handles dragging in all four directions', () => {
  const forward = normalizeDragBox(100, 120, 260, 300);
  assert.deepEqual(forward, {
    left: 100,
    top: 120,
    right: 260,
    bottom: 300,
    width: 160,
    height: 180,
  });

  const reverse = normalizeDragBox(260, 300, 100, 120);
  assert.deepEqual(reverse, forward);
});

test('rectsIntersect accurately detects overlapping and separated boxes', () => {
  const dragBox = normalizeDragBox(50, 50, 200, 200);
  const inside = normalizeDragBox(80, 80, 150, 150);
  const partial = normalizeDragBox(190, 190, 260, 260);
  const edgeTouch = normalizeDragBox(200, 100, 300, 180);
  const outsideRight = normalizeDragBox(201, 50, 300, 200);
  const outsideAbove = normalizeDragBox(50, 10, 200, 49);

  assert.equal(rectsIntersect(dragBox, inside), true);
  assert.equal(rectsIntersect(dragBox, partial), true);
  assert.equal(rectsIntersect(dragBox, edgeTouch), true);
  assert.equal(rectsIntersect(dragBox, outsideRight), false);
  assert.equal(rectsIntersect(dragBox, outsideAbove), false);
});

test('hasExceededDragThreshold respects diagonal deadzone', () => {
  assert.equal(hasExceededDragThreshold(2, 2, 6), false);
  assert.equal(hasExceededDragThreshold(5, 0, 6), false);
  assert.equal(hasExceededDragThreshold(6, 0, 6), true);
  assert.equal(hasExceededDragThreshold(4, 5, 6), true);
});

test('computeAutoScrollDelta triggers only near viewport top and bottom edges', () => {
  assert.equal(computeAutoScrollDelta(450, 900), 0);
  assert.ok(computeAutoScrollDelta(10, 900) < 0);
  assert.ok(computeAutoScrollDelta(890, 900) > 0);
  assert.equal(computeAutoScrollDelta(10, 0), 0);
});

test('resolveMarqueeModifier & applyMarqueeSelection implement replace, Shift-add, and Ctrl-toggle', () => {
  assert.equal(resolveMarqueeModifier({}), 'replace');
  assert.equal(resolveMarqueeModifier({ shiftKey: true }), 'add');
  assert.equal(resolveMarqueeModifier({ ctrlKey: true }), 'toggle');
  assert.equal(resolveMarqueeModifier({ metaKey: true }), 'toggle');

  const baseline = new Set(['a', 'b']);
  assert.deepEqual(
    [...applyMarqueeSelection(baseline, ['b', 'c'], 'replace')],
    ['b', 'c']
  );
  assert.deepEqual(
    [...applyMarqueeSelection(baseline, ['b', 'c'], 'add')],
    ['a', 'b', 'c']
  );
  assert.deepEqual(
    [...applyMarqueeSelection(baseline, ['b', 'c'], 'toggle')],
    ['a', 'c']
  );
});

test('applyExplorerClickSelection implements Shift range, Ctrl+Shift additive range, and Ctrl/single toggle', () => {
  const visible = ['img1', 'img2', 'img3', 'img4', 'img5'];

  // Step 1: Click img2 -> selected=[img2], anchor=img2
  const s1 = applyExplorerClickSelection({
    orderedVisibleIds: visible,
    currentSelectedIds: new Set(),
    clickedId: 'img2',
    anchorId: null,
    shiftKey: false,
    ctrlOrMetaKey: false,
  });
  assert.deepEqual([...s1.nextSelectedIds], ['img2']);
  assert.equal(s1.nextAnchorId, 'img2');

  // Step 2: Shift+Click img4 -> range img2..img4 selected, anchor preserved at img2
  const s2 = applyExplorerClickSelection({
    orderedVisibleIds: visible,
    currentSelectedIds: s1.nextSelectedIds,
    clickedId: 'img4',
    anchorId: s1.nextAnchorId,
    shiftKey: true,
    ctrlOrMetaKey: false,
  });
  assert.deepEqual([...s2.nextSelectedIds], ['img2', 'img3', 'img4']);
  assert.equal(s2.nextAnchorId, 'img2');

  // Step 3: Shift+Click backwards to img1 -> replaces range with img1..img2
  const s3 = applyExplorerClickSelection({
    orderedVisibleIds: visible,
    currentSelectedIds: s2.nextSelectedIds,
    clickedId: 'img1',
    anchorId: s2.nextAnchorId,
    shiftKey: true,
    ctrlOrMetaKey: false,
  });
  assert.deepEqual([...s3.nextSelectedIds], ['img1', 'img2']);
  assert.equal(s3.nextAnchorId, 'img2');

  // Step 4: Ctrl+Click img5 -> adds img5, moves anchor to img5
  const s4 = applyExplorerClickSelection({
    orderedVisibleIds: visible,
    currentSelectedIds: s3.nextSelectedIds,
    clickedId: 'img5',
    anchorId: s3.nextAnchorId,
    shiftKey: false,
    ctrlOrMetaKey: true,
  });
  assert.deepEqual([...s4.nextSelectedIds], ['img1', 'img2', 'img5']);
  assert.equal(s4.nextAnchorId, 'img5');

  // Step 5: Ctrl+Shift+Click img4 -> unions range img4..img5 onto existing selection
  const s5 = applyExplorerClickSelection({
    orderedVisibleIds: visible,
    currentSelectedIds: s4.nextSelectedIds,
    clickedId: 'img4',
    anchorId: s4.nextAnchorId,
    shiftKey: true,
    ctrlOrMetaKey: true,
  });
  assert.deepEqual([...s5.nextSelectedIds], ['img1', 'img2', 'img5', 'img4']);

  // Step 6: Shift+Click with no prior anchor defaults start to index 0
  const s6 = applyExplorerClickSelection({
    orderedVisibleIds: visible,
    currentSelectedIds: new Set(),
    clickedId: 'img3',
    anchorId: null,
    shiftKey: true,
    ctrlOrMetaKey: false,
  });
  assert.deepEqual([...s6.nextSelectedIds], ['img1', 'img2', 'img3']);
});

test('applySelectAllMatching selects all matching visible items in replace or add mode', () => {
  const current = new Set(['hidden_1']);
  const visible = ['v1', 'v2', 'v3'];

  assert.deepEqual(
    [...applySelectAllMatching(current, visible, 'replace')],
    ['v1', 'v2', 'v3']
  );
  assert.deepEqual(
    [...applySelectAllMatching(current, visible, 'add')],
    ['hidden_1', 'v1', 'v2', 'v3']
  );
});

test('shouldAllowMarqueeStart permits drags outside the image grid while blocking controls and modals', () => {
  const base = {
    button: 0,
    isActive: true,
    hasVisibleContainer: true,
    hasVisibleItems: true,
    hasOpenModal: false,
    insideScrollbarGutter: false,
    matchedBlockedElement: false,
    isMarqueeSurfaceOptIn: false,
  };

  assert.equal(shouldAllowMarqueeStart(base), true);
  assert.equal(shouldAllowMarqueeStart({ ...base, button: 2 }), false);
  assert.equal(shouldAllowMarqueeStart({ ...base, hasVisibleContainer: false }), false);
  assert.equal(shouldAllowMarqueeStart({ ...base, hasVisibleItems: false }), false);
  assert.equal(shouldAllowMarqueeStart({ ...base, hasOpenModal: true }), false);
  assert.equal(shouldAllowMarqueeStart({ ...base, insideScrollbarGutter: true }), false);
  assert.equal(shouldAllowMarqueeStart({ ...base, matchedBlockedElement: true }), false);
  assert.equal(
    shouldAllowMarqueeStart({
      ...base,
      matchedBlockedElement: true,
      isMarqueeSurfaceOptIn: true,
    }),
    true
  );
});
