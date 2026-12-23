import jwt from 'jsonwebtoken'

export function requireAuth(secret) {
  return (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '')
    if (!match) return res.status(401).json({ error: 'Bearer token required' })

    try {
      const claims = jwt.verify(match[1], secret, { algorithms: ['HS256'] })
      if (typeof claims.sub !== 'string' || !/^[1-9]\d*$/.test(claims.sub) ||
          !['fan', 'admin'].includes(claims.role) || !Number.isFinite(claims.exp)) {
        return res.status(401).json({ error: 'Invalid access token' })
      }
      req.auth = { userId: claims.sub, role: claims.role }
    } catch {
      return res.status(401).json({ error: 'Invalid access token' })
    }

    return next()
  }
}

export function requireAdmin(req, res, next) {
  if (req.auth?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' })
  }
  return next()
}
