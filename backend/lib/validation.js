const MAX_FIRESTORE_DOC_ID_LENGTH = 500;
const MAX_FIRESTORE_DOC_ID_BYTES = 1500;
const FIRESTORE_BATCH_CHUNK_SIZE = 450;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const RESERVED_DOC_ID_RE = /^__.*__$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validates that a value is a safe, single-segment Firestore document ID.
 * Rejects "/", ".", "..", "__*__" reserved names, control chars, empty/whitespace,
 * and overly long IDs that could trigger Firestore path injection or 500 errors.
 */
function isValidFirestoreDocId(value, maxLength = MAX_FIRESTORE_DOC_ID_LENGTH) {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.trim().length === 0) return false;
  if (value.length > maxLength) return false;
  if (Buffer.byteLength(value, "utf8") > MAX_FIRESTORE_DOC_ID_BYTES) return false;
  if (value === "." || value === "..") return false;
  if (value.includes("/")) return false;
  if (CONTROL_CHAR_RE.test(value)) return false;
  if (RESERVED_DOC_ID_RE.test(value)) return false;
  return true;
}

function normalizeActivityId(activityId) {
  if (typeof activityId !== "string") return "";
  return activityId.replace(/_\d{8}T\d{6}Z$/, "");
}

/**
 * Checks server-side whether an activity is locked in Firestore.
 * Matches firestore.rules semantics: a lock doc exists and `locked !== false`.
 */
async function isActivityLocked(userId, activityId, lockedCol) {
  if (!userId || typeof lockedCol !== "function") return false;
  const normalizedId = normalizeActivityId(activityId);
  if (!isValidFirestoreDocId(normalizedId)) return false;
  const doc = await lockedCol(userId).doc(normalizedId).get();
  return Boolean(doc?.exists && doc.data()?.locked !== false);
}

/**
 * Commits Firestore write operations in chunks below Firestore's 500-op batch limit.
 * Each operation: { type: "delete" | "update" | "set", ref, data?, options? }
 */
async function commitBatchInChunks(db, operations, chunkSize = FIRESTORE_BATCH_CHUNK_SIZE) {
  if (!Array.isArray(operations) || operations.length === 0) return 0;
  const size = Number.isInteger(chunkSize) && chunkSize > 0 && chunkSize <= 500
    ? chunkSize
    : FIRESTORE_BATCH_CHUNK_SIZE;
  let batchesCommitted = 0;
  for (let i = 0; i < operations.length; i += size) {
    const chunk = operations.slice(i, i + size);
    const batch = db.batch();
    for (const op of chunk) {
      if (op.type === "delete") {
        batch.delete(op.ref);
      } else if (op.type === "update") {
        batch.update(op.ref, op.data);
      } else if (op.type === "set") {
        if (op.options !== undefined) batch.set(op.ref, op.data, op.options);
        else batch.set(op.ref, op.data);
      } else {
        throw new Error(`Unsupported batch operation type: ${op.type}`);
      }
    }
    await batch.commit();
    batchesCommitted += 1;
  }
  return batchesCommitted;
}

module.exports = {
  MAX_FIRESTORE_DOC_ID_LENGTH,
  FIRESTORE_BATCH_CHUNK_SIZE,
  isPlainObject,
  isValidFirestoreDocId,
  normalizeActivityId,
  isActivityLocked,
  commitBatchInChunks
};
