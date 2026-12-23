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
