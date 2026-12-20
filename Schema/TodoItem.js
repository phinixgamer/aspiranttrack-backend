import mongoose from "mongoose";

const TodoItemSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    dateKey: {
      type: String,
      required: true,
      index: true, // Format: "YYYY-MM-DD" in local/IST day for clean daily/weekly/yearly grouping
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    source: {
      type: String,
      enum: ["auto", "custom"],
      default: "custom",
    },
    examName: {
      type: String,
      default: "SSC CGL 2026",
      trim: true,
    },
    subjectId: {
      type: String,
      default: "general",
      trim: true,
    },
    subjectName: {
      type: String,
      default: "General",
      trim: true,
    },
    topicId: {
      type: String,
      default: null, // Links to syllabus topicId when auto-generated or linked
    },
    completed: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

TodoItemSchema.index({ user: 1, dateKey: 1 });
TodoItemSchema.index({ user: 1, completedAt: 1 });

const TodoItem = mongoose.model("TodoItem", TodoItemSchema);

export default TodoItem;