import express from "express";
import mongoose from "mongoose";
import TodoItem from "../Schema/TodoItem.js";
import TopicProgress from "../Schema/TopicProgress.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

const getUserId = (req) => req.user?.id || req.user?._id || req.user?.user?.id;

function formatDateKey(dateInput = new Date()) {
  const d = new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rankTopic(topic, nowMs) {
  const isNeedsRevision = topic.status === "Needs Revision";
  const dueMs = topic.nextRevisionDate ? new Date(topic.nextRevisionDate).getTime() : null;
  const isDue = dueMs !== null && !Number.isNaN(dueMs) && dueMs <= nowMs && topic.status !== "Pending";

  let tier = 3;
  if (isNeedsRevision || isDue) {
    tier = 1;
  } else if (topic.status === "Pending") {
    tier = 2;
  }

  const overdueBoost = isDue ? Math.max(0, (nowMs - dueMs) / (1000 * 60 * 60 * 24)) : 0;
  const weakBoost = (topic.weakCount || 0) * 10;
  const score = overdueBoost + weakBoost;

  return { tier, score };
}

async function generateAutoTodosForUser({ userId, dateKey, examName, perSubject = 3 }) {
  const clampedPerSubject = Math.min(Math.max(Number(perSubject) || 3, 2), 3);

  const syllabusDB = mongoose.connection.client.db("ExamTracker");
  const syllabusDocs = await syllabusDB.collection("syllabus").find({}).toArray();
  const progressDocs = await TopicProgress.find({ user: userId }).lean();

  const progressMap = {};
  for (const doc of progressDocs) {
    progressMap[doc.topicId] = doc;
  }

  const nowMs = Date.now();
  const docsToInsert = [];

  for (const subject of syllabusDocs) {
    const candidates = [];
    for (const chapter of subject.chapters || []) {
      for (const topic of chapter.topics || []) {
        const saved = progressMap[topic.topicId];
        candidates.push({
          topicId: topic.topicId,
          name: topic.name,
          chapterName: chapter.name,
          status: saved?.status || "Pending",
          weakCount: saved?.weakCount || 0,
          nextRevisionDate: saved?.nextRevisionDate || null,
          lastRevised: saved?.lastRevised || null,
        });
      }
    }

    candidates.sort((a, b) => {
      const ra = rankTopic(a, nowMs);
      const rb = rankTopic(b, nowMs);
      if (ra.tier !== rb.tier) return ra.tier - rb.tier;
      if (rb.score !== ra.score) return rb.score - ra.score;
      const aRev = a.lastRevised ? new Date(a.lastRevised).getTime() : 0;
      const bRev = b.lastRevised ? new Date(b.lastRevised).getTime() : 0;
      return aRev - bRev;
    });

    const picked = candidates.slice(0, clampedPerSubject);
    for (const item of picked) {
      docsToInsert.push({
        user: userId,
        dateKey,
        title: `${item.name} (${item.chapterName})`,
        source: "auto",
        examName: examName || "SSC CGL 2026",
        subjectId: subject.subjectId,
        subjectName: subject.subjectName,
        topicId: item.topicId,
        completed: false,
        completedAt: null,
      });
    }
  }

  if (docsToInsert.length > 0) {
    await TodoItem.insertMany(docsToInsert);
  }

  return TodoItem.find({ user: userId, dateKey }).sort({ source: 1, createdAt: 1 }).lean();
}

// GET /todos?date=YYYY-MM-DD&auto=true&perSubject=3&examName=...
router.get("/todos", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "User ID missing from token" });

    const dateKey = req.query.date || formatDateKey();
    const autoEnabled = req.query.auto !== "false";
    const perSubject = req.query.perSubject || 3;
    const examName = req.query.examName || "SSC CGL 2026";

    let todos = await TodoItem.find({ user: userId, dateKey })
      .sort({ source: 1, createdAt: 1 })
      .lean();

    const hasAutoForDay = todos.some((t) => t.source === "auto");
    if (autoEnabled && !hasAutoForDay) {
      todos = await generateAutoTodosForUser({ userId, dateKey, examName, perSubject });
    }

    return res.status(200).json(todos);
  } catch (error) {
    console.error("Error fetching todos:", error);
    return res.status(500).json({ message: "Server error while fetching todos" });
  }
});

// POST /todos/generate — Regenerate today's auto subject topics (preserves custom tasks)
router.post("/todos/generate", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "User ID missing from token" });

    const dateKey = req.body.dateKey || formatDateKey();
    const perSubject = req.body.perSubject || 3;
    const examName = req.body.examName || "SSC CGL 2026";

    await TodoItem.deleteMany({ user: userId, dateKey, source: "auto" });
    const todos = await generateAutoTodosForUser({ userId, dateKey, examName, perSubject });

    return res.status(200).json(todos);
  } catch (error) {
    console.error("Error regenerating auto todos:", error);
    return res.status(500).json({ message: "Server error while generating auto todos" });
  }
});

// POST /todos — Add a custom to-do item
router.post("/todos", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "User ID missing from token" });

    const { title, dateKey, subjectName, examName } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ message: "To-do title is required" });
    }

    const created = await TodoItem.create({
      user: userId,
      dateKey: dateKey || formatDateKey(),
      title: title.trim(),
      source: "custom",
      examName: examName || "SSC CGL 2026",
      subjectId: (subjectName || "custom").toLowerCase().replace(/\s+/g, "-"),
      subjectName: subjectName?.trim() || "Custom Task",
      topicId: null,
      completed: false,
      completedAt: null,
    });

    return res.status(201).json(created);
  } catch (error) {
    console.error("Error creating todo:", error);
    return res.status(500).json({ message: "Server error while creating todo" });
  }
});

// PATCH /todos/:id — Toggle completion state
router.patch("/todos/:id", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "User ID missing from token" });

    const existing = await TodoItem.findOne({ _id: req.params.id, user: userId });
    if (!existing) {
      return res.status(404).json({ message: "To-do item not found" });
    }

    const nextCompleted =
      typeof req.body.completed === "boolean" ? req.body.completed : !existing.completed;

    existing.completed = nextCompleted;
    existing.completedAt = nextCompleted ? new Date() : null;
    await existing.save();

    return res.status(200).json(existing);
  } catch (error) {
    console.error("Error updating todo:", error);
    return res.status(500).json({ message: "Server error while updating todo" });
  }
});

// DELETE /todos/:id — Remove a to-do item
router.delete("/todos/:id", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "User ID missing from token" });

    const deleted = await TodoItem.findOneAndDelete({ _id: req.params.id, user: userId });
    if (!deleted) {
      return res.status(404).json({ message: "To-do item not found" });
    }

    return res.status(200).json({ message: "To-do item deleted" });
  } catch (error) {
    console.error("Error deleting todo:", error);
    return res.status(500).json({ message: "Server error while deleting todo" });
  }
});

// GET /todos/stats?date=YYYY-MM-DD — Daily, Weekly, and Yearly completion stats
router.get("/todos/stats", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "User ID missing from token" });

    const refDate = req.query.date ? new Date(`${req.query.date}T12:00:00`) : new Date();
    const todayKey = formatDateKey(refDate);

    // Current week (Monday .. Sunday)
    const dayOfWeek = refDate.getDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStart = new Date(refDate);
    weekStart.setDate(refDate.getDate() + diffToMon);
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);

    const weekStartKey = formatDateKey(weekStart);
    const weekEndKey = formatDateKey(weekEnd);
    const yearPrefix = `${refDate.getFullYear()}-`;

    const [dailyItems, weeklyItems, yearlyItems] = await Promise.all([
      TodoItem.find({ user: userId, dateKey: todayKey }).lean(),
      TodoItem.find({
        user: userId,
        dateKey: { $gte: weekStartKey, $lte: weekEndKey },
      }).lean(),
      TodoItem.find({
        user: userId,
        dateKey: { $regex: `^${yearPrefix}` },
      }).lean(),
    ]);

    const summarize = (items) => {
      const total = items.length;
      const completed = items.filter((i) => i.completed).length;
      const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
      return { completed, total, rate };
    };

    return res.status(200).json({
      daily: summarize(dailyItems),
      weekly: summarize(weeklyItems),
      yearly: summarize(yearlyItems),
    });
  } catch (error) {
    console.error("Error calculating todo stats:", error);
    return res.status(500).json({ message: "Server error while calculating stats" });
  }
});

export default router;