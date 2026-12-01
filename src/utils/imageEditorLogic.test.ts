import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampEditorAngle,
  computeRotatedDimensions,
  countEditorEdits,
  createDefaultEditorDocument,
  createImageOverlayLayer,
  createInitialEditorHistory,
  createStickerLayer,
  createTextLayer,
  getResizeHandlePosition,
  getRotateHandlePosition,
  getElementPixelBox,
  hitTestEditorElement,
  moveElementOrder,
  pushEditorHistory,
  redoEditorHistory,
  rotateAngleBy,
  undoEditorHistory,
} from './imageEditorLogic';

test('computeRotatedDimensions swaps dimensions cleanly at 90 and 270 degrees', () => {
  assert.deepEqual(computeRotatedDimensions(1200, 800, 0), { width: 1200, height: 800 });
  assert.deepEqual(computeRotatedDimensions(1200, 800, 90), { width: 800, height: 1200 });
  assert.deepEqual(computeRotatedDimensions(1200, 800, -90), { width: 800, height: 1200 });
  assert.deepEqual(computeRotatedDimensions(1200, 800, 180), { width: 1200, height: 800 });

  const diag = computeRotatedDimensions(100, 100, 45);
  assert.equal(diag.width, 141);
  assert.equal(diag.height, 141);
});

test('rotateAngleBy wraps angle cleanly within [-180, 180]', () => {
  assert.equal(rotateAngleBy(0, 90), 90);
  assert.equal(rotateAngleBy(90, 90), 180);
  assert.equal(rotateAngleBy(180, 90), -90);
  assert.equal(rotateAngleBy(-90, -90), -180);
  assert.equal(clampEditorAngle(360), 0);
});

test('undoEditorHistory and redoEditorHistory step forward and backward deterministically', () => {
  const initial = createDefaultEditorDocument();
  let history = createInitialEditorHistory(initial);

  const doc1 = createDefaultEditorDocument();
  doc1.transform.rotationDeg = 90;
  history = pushEditorHistory(history, doc1);

  const doc2 = createDefaultEditorDocument();
  doc2.transform.rotationDeg = 90;
  doc2.elements.push(createTextLayer('t1', { text: 'Hello' }));
  history = pushEditorHistory(history, doc2);

  assert.equal(history.present.elements.length, 1);
  assert.equal(history.past.length, 2);

  history = undoEditorHistory(history);
  assert.equal(history.present.elements.length, 0);
  assert.equal(history.present.transform.rotationDeg, 90);
  assert.equal(history.future.length, 1);

  history = redoEditorHistory(history);
  assert.equal(history.present.elements.length, 1);
  assert.equal((history.present.elements[0] as { text: string }).text, 'Hello');
});

test('moveElementOrder reorders layers front/back/forward/backward', () => {
  const a = createStickerLayer('a', 'star');
  const b = createTextLayer('b');
  const c = createImageOverlayLayer('c', {
    src: 'data:image/png;base64,abc',
    filename: 'badge.png',
    naturalWidth: 200,
    naturalHeight: 100,
  });
  const base = [a, b, c];

  assert.deepEqual(
    moveElementOrder(base, 'a', 'forward').map((e) => e.id),
    ['b', 'a', 'c']
  );
  assert.deepEqual(
    moveElementOrder(base, 'c', 'backward').map((e) => e.id),
    ['a', 'c', 'b']
  );
  assert.deepEqual(
    moveElementOrder(base, 'a', 'front').map((e) => e.id),
    ['b', 'c', 'a']
  );
  assert.deepEqual(
    moveElementOrder(base, 'c', 'back').map((e) => e.id),
    ['c', 'a', 'b']
  );
});

test('hitTestEditorElement prioritizes top layer body and selected layer handles', () => {
  const back = createStickerLayer('back', 'heart', { x: 0.5, y: 0.5, sizeRatio: 0.3 });
  const front = createTextLayer('front', { x: 0.5, y: 0.5, text: 'Top Label' });
  const elements = [back, front];

  const hitCenter = hitTestEditorElement(elements, 500, 400, 1000, 800, 'front');
  assert.deepEqual(hitCenter, { elementId: 'front', handle: 'body' });

  const box = getElementPixelBox(front, 1000, 800);
  const rotHandle = getRotateHandlePosition(box);
  const hitRot = hitTestEditorElement(elements, rotHandle.x, rotHandle.y, 1000, 800, 'front');
  assert.deepEqual(hitRot, { elementId: 'front', handle: 'rotate' });

  const resizeHandle = getResizeHandlePosition(box);
  const hitResize = hitTestEditorElement(
    elements,
    resizeHandle.x,
    resizeHandle.y,
    1000,
    800,
    'front'
  );
  assert.deepEqual(hitResize, { elementId: 'front', handle: 'resize-se' });

  assert.equal(hitTestEditorElement(elements, 15, 15, 1000, 800, 'front'), null);
});

test('countEditorEdits sums transform, strokes, and elements cleanly', () => {
  const doc = createDefaultEditorDocument();
  assert.equal(countEditorEdits(doc), 0);

  doc.transform.rotationDeg = 90;
  doc.transform.flipH = true;
  doc.strokes.push({
    id: 's1',
    mode: 'brush',
    color: '#FFFFFF',
    opacity: 1,
    sizeRatio: 0.02,
    points: [
      { x: 0.1, y: 0.1 },
      { x: 0.2, y: 0.2 },
    ],
  });
  doc.elements.push(createStickerLayer('st1', 'crown'));
  assert.equal(countEditorEdits(doc), 4);
});
