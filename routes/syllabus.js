import express from "express";
import mongoose from "mongoose";
import TopicProgress from "../Schema/TopicProgress.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

const getUserId = (req) => req.user?.id || req.user?._id || req.user?.user?.id;

// Helper: Calculate next revision date based on forgetting-curve intervals
function calculateNextRevisionDate(revCount, baseDate = new Date()) {
  const intervalsInDays = [1, 3, 7, 15, 30];
  const index = Math.min(Math.max(revCount, 0), intervalsInDays.length - 1);
  const nextDate = new Date(baseDate);
  nextDate.setDate(nextDate.getDate() + intervalsInDays[index]);
  return nextDate;
}

// GET: Fetch shared syllabus catalog + merge current student's smart progress
router.get("/syllabus", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "User ID missing from token" });
    }

    const syllabusDB = mongoose.connection.client.db("ExamTracker");
    const syllabusDocs = await syllabusDB.collection("syllabus").find({}).toArray();

    const progressDocs = await TopicProgress.find({ user: userId }).lean();
    const progressMap = {};
    for (const doc of progressDocs) {
      progressMap[doc.topicId] = doc;
    }

    const mergedSyllabus = syllabusDocs.map((subject) => ({
      ...subject,
      chapters: (subject.chapters || []).map((chapter) => ({
        ...chapter,
        topics: (chapter.topics || []).map((topic) => {
          const saved = progressMap[topic.topicId];
          return {
            ...topic,
            status: saved ? saved.status : "Pending",
            rev: saved ? saved.rev : 0,
            weakCount: saved ? saved.weakCount || 0 : 0,
            lastRevised: saved ? saved.lastRevised : null,
            nextRevisionDate: saved ? saved.nextRevisionDate || null : null,
          };
        }),
      })),
    }));

    return res.status(200).json(mergedSyllabus);
  } catch (error) {
    console.error("Error fetching syllabus:", error);
    return res.status(500).json({ message: "Server error while fetching syllabus" });
  }
});

// PATCH: Update status OR log a spaced-repetition revision round
router.patch("/syllabus/progress/:topicId", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "User ID missing from token" });
    }

    const { topicId } = req.params;
    const { status, rev, logRevision } = req.body;
    const now = new Date();

    const existing = await TopicProgress.findOne({ user: userId, topicId });

    // Case A: Explicit "+ Revise" click (increments rev & pushes nextRevisionDate forward)
    if (logRevision) {
      const currentRev = existing?.rev || 0;
      const nextRev = currentRev + 1;
      const currentStatus = existing?.status || "Pending";

      // Promote Pending -> Needs Revision on first revision; keep Mastered if already Mastered
      const nextStatus =
        status !== undefined
          ? status
          : currentStatus === "Pending"
          ? "Needs Revision"
          : currentStatus;

      const updated = await TopicProgress.findOneAndUpdate(
        { user: userId, topicId },
        {
          $set: {
            status: nextStatus,
            rev: nextRev,
            lastRevised: now,
            nextRevisionDate: calculateNextRevisionDate(nextRev, now),
          },
          $setOnInsert: {
            weakCount: 0,
          },
        },
        { upsert: true, new: true, runValidators: true }
      );

      return res.status(200).json(updated);
    }

    // Case B: Direct status or rev update (preserves existing rev unless explicitly passed)
    const updateFields = {
      lastRevised: now,
    };

    if (status !== undefined) {
      updateFields.status = status;
      if (status === "Pending") {
        updateFields.nextRevisionDate = null;
      } else {
        const effectiveRev = rev !== undefined ? rev : Math.max(existing?.rev || 0, 1);
        updateFields.rev = effectiveRev;
        updateFields.nextRevisionDate = calculateNextRevisionDate(effectiveRev, now);
      }
    }

    if (rev !== undefined) {
      updateFields.rev = rev;
      updateFields.nextRevisionDate =
        rev > 0 ? calculateNextRevisionDate(rev, now) : null;
    }

    const updatedProgress = await TopicProgress.findOneAndUpdate(
      { user: userId, topicId },
      {
        $set: updateFields,
        $setOnInsert: { weakCount: 0 },
      },
      { upsert: true, new: true, runValidators: true }
    );

    return res.status(200).json(updatedProgress);
  } catch (error) {
    console.error("Error updating topic progress:", error);
    return res.status(500).json({ message: "Server error while updating progress" });
  }
});

export default router;