/**
 * Transaction and MySQL lock error helpers supporting both live MySQL connections
 * and mocked Jest pools where `pool.getConnection()` may be undefined.
 */

export async function withTransaction(pool, callback) {
  const connection =
    pool && typeof pool.getConnection === 'function'
      ? await pool.getConnection()
      : null;

  if (!connection) {
    return callback(pool, { isDedicated: false });
  }

  await connection.beginTransaction();
  try {
    const result = await callback(connection, { isDedicated: true });
    await connection.commit();
    return result;
  } catch (error) {
    if (typeof connection.rollback === 'function') {
      await connection.rollback().catch(() => {});
    }
    throw error;
  } finally {
    if (typeof connection.release === 'function') {
      connection.release();
    }
  }
}

export function mapDbConcurrencyError(
  error,
  {
    duplicateMessage = 'Xung đột khóa dữ liệu đồng thời (Duplicate active lock).',
    deadlockMessage = 'Hệ thống đang có giao dịch cạnh tranh trên cùng nhân sự, vui lòng thử lại.'
  } = {}
) {
  if (!error) return error;
  if (error.errno === 1062 || error.code === 'ER_DUP_ENTRY') {
    const conflictErr = new Error(duplicateMessage);
    conflictErr.statusCode = 409;
    conflictErr.code = 'CONCURRENT_RESOURCE_LOCKED';
    return conflictErr;
  }
  if (error.errno === 1213 || error.errno === 1205 || error.code === 'ER_LOCK_DEADLOCK') {
    const lockErr = new Error(deadlockMessage);
    lockErr.statusCode = 409;
    lockErr.code = 'LOCK_CONTENTION';
    return lockErr;
  }
  return error;
}
