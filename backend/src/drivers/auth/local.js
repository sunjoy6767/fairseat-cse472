// Local auth: student ID + password checked with bcrypt, then a signed HS256 JWT.
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { unauthorized } from '../../lib/errors.js';

export function createLocalAuth(config, data) {
  // All 2,000 mock students share one password hash, so a burst of logins would
  // otherwise run the same ~100 ms bcrypt comparison thousands of times. We cache
  // successful verifications keyed by sha256(hash + password); a changed hash or
  // a wrong password never hits the cache. Bounded to keep memory flat.
  const verified = new Set();
  const MAX_CACHE = 10_000;
  const cacheKey = (hash, password) => createHash('sha256').update(`${hash}\u0000${password}`).digest('hex');

  async function checkPassword(password, hash) {
    const key = cacheKey(hash, password);
    if (verified.has(key)) return true;
    const ok = await bcrypt.compare(password, hash);
    if (ok) {
      if (verified.size >= MAX_CACHE) verified.clear();
      verified.add(key);
    }
    return ok;
  }

  return {
    name: 'local',

    async login(studentId, password) {
      const student = await data.getStudent(String(studentId));
      // Same error for unknown user and wrong password (no user enumeration).
      if (!student || !(await checkPassword(String(password), student.passwordHash))) {
        throw unauthorized('Invalid student ID or password', 'invalid_credentials');
      }
      const token = jwt.sign({ sub: student.studentId, name: student.name }, config.jwtSecret, {
        expiresIn: config.jwtExpiresIn,
        issuer: 'fairseat',
      });
      return { token, student };
    },

    /** Returns { studentId, name } or throws 401. */
    async verify(token) {
      try {
        const claims = jwt.verify(token, config.jwtSecret, { issuer: 'fairseat' });
        return { studentId: claims.sub, name: claims.name };
      } catch {
        throw unauthorized('Session expired or invalid. Please sign in again.', 'invalid_token');
      }
    },
  };
}
