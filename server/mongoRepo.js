import mongoose from 'mongoose';
import { User, Progress } from './models.js';

const plain = (d) => (d ? d.toObject({ versionKey: false }) : null);
const userOut = (d) => (d ? { id: String(d._id), name: d.name, email: d.email, passwordHash: d.passwordHash, tokenVersion: d.tokenVersion, resetTokenHash: d.resetTokenHash, resetExpires: d.resetExpires, createdAt: d.createdAt } : null);

export async function connectMongo(uri) {
  if (!uri) throw new Error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  await Promise.all([User.init(), Progress.init()]); // make sure the unique indexes exist
}

// Repository over MongoDB. server/app.js only talks to this interface.
export function createMongoRepo() {
  return {
    kind: 'mongo',
    async createUser({ name, email, passwordHash }) {
      try { return userOut(await User.create({ name, email, passwordHash })); }
      catch (e) { if (e?.code === 11000) throw Object.assign(new Error('duplicate'), { code: 'DUPLICATE' }); throw e; }
    },
    async findUserByEmail(email) { return userOut(await User.findOne({ email: String(email).toLowerCase() })); },
    async findUserById(id) {
      if (!mongoose.isValidObjectId(id)) return null;
      return userOut(await User.findById(id));
    },
    async setResetToken(id, hash, expires) { await User.updateOne({ _id: id }, { resetTokenHash: hash, resetExpires: expires }); },
    async findUserByResetToken(hash) { return userOut(await User.findOne({ resetTokenHash: hash, resetExpires: { $gt: new Date() } })); },
    async setPassword(id, passwordHash) {
      await User.updateOne({ _id: id }, { passwordHash, resetTokenHash: null, resetExpires: null, $inc: { tokenVersion: 1 } });
    },
    async getProgress(userId) { return plain(await Progress.findOne({ userId })); },
    // atomic read-merge-write: fn(current|null) -> next fields. Retries if another device wrote in between.
    async updateProgress(userId, fn) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const cur = plain(await Progress.findOne({ userId }));
        const next = fn(cur);
        if (!cur) {
          try { return plain(await Progress.create({ userId, rev: 1, ...next })); }
          catch (e) { if (e?.code === 11000) continue; throw e; }
        }
        const r = await Progress.findOneAndUpdate({ userId, rev: cur.rev }, { ...next, rev: cur.rev + 1 }, { new: true });
        if (r) return plain(r);
      }
      throw Object.assign(new Error('Could not save progress, please retry.'), { code: 'CONFLICT' });
    },
  };
}
