const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

initializeApp();

exports.deleteUserCompletely = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Tenés que iniciar sesión.");
  }

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const adminSnap = await db.doc(`admins/${callerUid}`).get();

  if (!adminSnap.exists) {
    throw new HttpsError("permission-denied", "Solo un administrador puede eliminar usuarios.");
  }

  const targetUid = String(request.data?.uid || "").trim();
  if (!targetUid || targetUid.length > 128) {
    throw new HttpsError("invalid-argument", "El usuario indicado no es válido.");
  }
  if (targetUid === callerUid) {
    throw new HttpsError("failed-precondition", "No podés eliminar tu propia cuenta desde acá.");
  }

  const targetAdmin = await db.doc(`admins/${targetUid}`).get();
  if (targetAdmin.exists) {
    throw new HttpsError("failed-precondition", "No se puede eliminar una cuenta administradora desde esta pantalla.");
  }

  try {
    // Elimina al usuario como entrenador y lo desvincula de todos los entrenadores.
    const trainersSnap = await db.collection("trainers").get();
    const batch = db.batch();
    let batchWrites = 0;

    trainersSnap.docs.forEach((trainerDoc) => {
      if (trainerDoc.id === targetUid) {
        batch.delete(trainerDoc.ref);
        batchWrites++;
        return;
      }
      const data = trainerDoc.data();
      if (Array.isArray(data.playerIds) && data.playerIds.includes(targetUid)) {
        batch.update(trainerDoc.ref, {
          playerIds: data.playerIds.filter((id) => id !== targetUid),
          updatedAt: new Date()
        });
        batchWrites++;
      }
    });

    if (batchWrites) await batch.commit();

    // Si el usuario eliminado era entrenador, retirar también las rutinas
    // que ese entrenador había asignado a otros jugadores.
    const usersSnap = await db.collection("users").get();
    let cleanupBatch = db.batch();
    let cleanupCount = 0;
    for (const userDoc of usersSnap.docs) {
      if (userDoc.id === targetUid) continue;
      const appDataRef = userDoc.ref.collection("appData").doc("main");
      const appDataSnap = await appDataRef.get();
      if (appDataSnap.exists && appDataSnap.get("assignedRoutineBy") === targetUid) {
        cleanupBatch.update(appDataRef, {
          assignedRoutine: FieldValue.delete(),
          assignedRoutineBy: FieldValue.delete(),
          assignedRoutineId: FieldValue.delete(),
          assignedRoutineAt: FieldValue.delete()
        });
        cleanupCount++;
        if (cleanupCount === 450) {
          await cleanupBatch.commit();
          cleanupBatch = db.batch();
          cleanupCount = 0;
        }
      }
    }
    if (cleanupCount) await cleanupBatch.commit();

    // recursiveDelete también elimina appData y cualquier subcolección del usuario.
    const userRef = db.doc(`users/${targetUid}`);
    await db.recursiveDelete(userRef);

    // Se borra Authentication al final. Si falla, se puede volver a ejecutar:
    // la limpieza de Firestore es idempotente y la cuenta se vuelve a intentar borrar.
    try {
      await getAuth().deleteUser(targetUid);
    } catch (error) {
      if (error.code !== "auth/user-not-found") throw error;
    }

    return { success: true, uid: targetUid };
  } catch (error) {
    console.error("Error al eliminar usuario completamente:", targetUid, error);
    throw new HttpsError("internal", "No se pudo completar la eliminación. No vuelvas a crear la cuenta todavía; revisá el error y volvé a intentar.");
  }
});
