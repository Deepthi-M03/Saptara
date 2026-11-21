import type { Queryable } from "./db/pg.ts";

/** Matrimony features are for "General + Matrimony" members; administrators always have them. */
export async function hasMatrimonyAccess(db: Queryable, userId: string): Promise<boolean> {
  const r = (await db.query(`SELECT u."matrimonyAccess" OR EXISTS (SELECT 1 FROM "UserRole" WHERE "userId"=u.id AND role='ADMIN'::"Role") AS ok FROM "User" u WHERE u.id=$1`, [userId]))[0];
  return r?.ok === true;
}

/** New accounts get Matrimony access unless the admin turned the "access.matrimonyByDefault" setting off. */
export async function applyDefaultAccess(db: Queryable, userId: string) {
  const s = (await db.query(`SELECT value FROM "AppSetting" WHERE key='access.matrimonyByDefault'`))[0];
  const on = s ? s.value === true || Number(s.value) === 1 : true;
  await db.query(`UPDATE "User" SET "matrimonyAccess"=$2 WHERE id=$1`, [userId, on]);
}
