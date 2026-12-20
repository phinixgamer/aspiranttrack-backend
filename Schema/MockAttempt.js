import mongoose from "mongoose";

const MockAttemptSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    examName: {
      type: String,
      required: true,
      trim: true, // e.g., "SSC CGL Tier 1", "RRB NTPC CBT 1"
    },
    testTitle: {
      type: String,
      required: true,
      trim: true, // e.g., "Testbook Full Mock #04"
    },
    platform: {
      type: String,
      default: "Testbook",
      trim: true, // e.g., "Testbook", "Oliveboard", "PYQ"
    },
    score: {
      type: Number,
      required: true,
    },
    totalMarks: {
      type: Number,
      required: true,
    },
    correctCount: {
      type: Number,
      default: 0,
    },
    wrongCount: {
      type: Number,
      default: 0,
    },
    unattemptedCount: {
      type: Number,
      default: 0,
    },
    weakTopicIds: {
      type: [String],
      default: [], // Links directly to topicId values in your syllabus
    },
    notes: {
      type: String,
      default: "",
      trim: true, // e.g., "Silly calculation errors in DI, revise circle tangents"
    },
    takenAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

const MockAttempt = mongoose.model("MockAttempt", MockAttemptSchema);

export default MockAttempt;