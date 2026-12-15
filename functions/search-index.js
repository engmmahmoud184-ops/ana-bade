const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { getFirestore } = require("firebase-admin/firestore");

const fields = {
  providers: ["providedItems", "specialtyIds", "categoryId", "listingExpiresAt"],
  regions: ["nameAr", "nameEn"],
  towns: ["nameAr", "nameEn", "legacyKey", "regionId"],
  categories: ["nameAr", "nameEn", "order"],
  specialties: ["nameAr", "nameEn", "categoryId", "order"]
};

function publicRow(snapshot, collection) {
  const data = snapshot.data();
  if (!data?.isActive) return null;
  const row = {};
  for (const key of fields[collection]) {
    if (data[key] != null) row[key] = data[key];
  }
  if (collection !== "providers") return { id:snapshot.id, ...row };
  if (!Array.isArray(row.providedItems) || !row.providedItems.length || !Array.isArray(row.specialtyIds)) return null;
  if (row.listingExpiresAt?.toMillis) row.listingExpiresAt = row.listingExpiresAt.toMillis();
  return row;
}

async function rebuild(db, collection) {
  const target = db.collection("searchIndex").doc(collection);
  await db.runTransaction(async transaction => {
    // Serialize competing rebuilds before reading the latest source data.
    await transaction.get(target);
    const snapshot = await db.collection(collection).where("isActive", "==", true)
      .select("isActive", ...fields[collection]).get();
    const rows = snapshot.docs.map(doc => publicRow(doc, collection)).filter(Boolean);
    if (collection === "categories" || collection === "specialties") {
      rows.sort((a, b) => (a.order || 0) - (b.order || 0));
    }
    transaction.set(target, { rows });
  });
}

function watch(collection) {
  return onDocumentWritten({ document:collection + "/{id}", retry:true, maxInstances:2 }, async event => {
    const before = publicRow(event.data.before, collection);
    const after = publicRow(event.data.after, collection);
    if (JSON.stringify(before) !== JSON.stringify(after)) await rebuild(getFirestore(), collection);
  });
}

module.exports = { watch };

// Run once after installing the triggers to include existing records.
if (require.main === module) {
  require("firebase-admin/app").initializeApp();
  const db = getFirestore();
  Promise.all(Object.keys(fields).map(key => rebuild(db, key)))
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
}
