import mongoose from 'mongoose';

const { Schema } = mongoose;

export const User = mongoose.models.User || mongoose.model('User', new Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true },     // bcrypt hash, never the password
  tokenVersion: { type: Number, default: 0 },          // bump to invalidate every issued session
  resetTokenHash: { type: String, default: null },
  resetExpires: { type: Date, default: null },
}, { timestamps: true }));

// One progress document per user (unique index => one player can never touch another's).
export const Progress = mongoose.models.Progress || mongoose.model('Progress', new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  rev: { type: Number, default: 0 },                   // optimistic-concurrency counter
  data: { type: Schema.Types.Mixed, required: true },  // sanitized save (levels map); the single source of truth
  // derived, human-readable view of the save
  completedLevels: { type: [Number], default: [] },
  highestUnlockedLevel: { type: Number, default: 1, min: 1 },
  currentLevel: { type: Number, default: 1, min: 1 },
  totalPlayTime: { type: Number, default: 0, min: 0 },
  levelStatistics: { type: [new Schema({ levelId: Number, bestSeconds: Number, bestTimelines: Number, stars: Number, attempts: Number }, { _id: false })], default: [] },
  lastPlayedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false }));
