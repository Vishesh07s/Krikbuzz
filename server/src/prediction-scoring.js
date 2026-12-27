export const predictionBuckets = ['0-5', '6-10', '11+']

export function bucketForRuns(runs) {
  if (runs <= 5) return predictionBuckets[0]
  if (runs <= 10) return predictionBuckets[1]
  return predictionBuckets[2]
}

export async function settleOver(client, matchId, { roundId, innings, over }) {
  const scope = [matchId, roundId, innings, over]
  const { rows: [{ runs }] } = await client.query(
    `SELECT COALESCE(SUM(batter_runs + extras), 0) AS runs
     FROM balls WHERE match_id = $1 AND round_id = $2 AND innings = $3 AND over = $4`, scope
  )
  const actual = predictionBuckets.indexOf(bucketForRuns(Number(runs))) + 1
  const result = await client.query(
    `UPDATE predictions
     SET points = CASE ABS(array_position($5::text[], bucket) - $6::integer)
       WHEN 0 THEN 10
       WHEN 1 THEN 3
       ELSE 0
     END
     WHERE match_id = $1 AND round_id = $2 AND innings = $3 AND over = $4 AND points IS NULL`,
    [...scope, predictionBuckets, actual]
  )
  return result.rowCount
}

export async function readLatestPredictionResult(db, matchId, userId) {
  const { rows: [row] } = await db.query(
    `WITH latest AS (
       SELECT match_id, round_id, innings, over, bucket, points
       FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND points IS NOT NULL
       ORDER BY round_id DESC, innings DESC, over DESC LIMIT 1
     )
     SELECT p.round_id AS "roundId", p.innings, p.over, p.bucket AS "predictedBucket", p.points,
            (SELECT SUM(b.batter_runs + b.extras)::integer FROM balls b
             WHERE b.match_id = p.match_id AND b.round_id = p.round_id
               AND b.innings = p.innings AND b.over = p.over) AS "actualRuns"
     FROM latest p`, [matchId, userId]
  )
  if (!row || row.actualRuns == null) return null
  const result = { 10: 'correct', 3: 'adjacent', 0: 'incorrect' }[row.points]
  return { ...row, actualBucket: bucketForRuns(row.actualRuns), result }
}
