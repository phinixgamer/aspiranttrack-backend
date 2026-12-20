import mongoose from "mongoose";

const TopicProgressSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    topicId: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Needs Revision", "Mastered"],
      default: "Pending",
    },
    rev: {
      type: Number,
      default: 0,
      min: 0,
    },
    weakCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastRevised: {
      type: Date,
      default: null,
    },
    nextRevisionDate: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Fast per-user + per-topic lookup
TopicProgressSchema.index({ user: 1, topicId: 1 }, { unique: true });

const TopicProgress = mongoose.model("TopicProgress", TopicProgressSchema);

export default TopicProgress;