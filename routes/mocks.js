import express from "express";
import MockAttempt from "../Schema/MockAttempt.js";
import TopicProgress from "../Schema/TopicProgress.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Helper to extract logged-in user's ID from JWT payload
const getUserId = (req) => req.user?.id || req.user?._id || req.user?.user?.id;

// 1. GET /mocks — Fetch all attempted mocks for the current student
router.get("/mocks", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "User ID missing from token" });
    }

    const mocks = await MockAttempt.find({ user: userId })
      .sort({ takenAt: -1, createdAt: -1 })
      .lean();

    return res.status(200).json(mocks);
  } catch (error) {
    console.error("Error fetching mocks:", error);
    return res.status(500).json({ message: "Server error while fetching mocks" });
  }
});

// 2. POST /mocks — Save a mock attempt & sync weakTopicIds into TopicProgress
router.post("/mocks", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "User ID missing from token" });
    }

    const {
      examName,
      testTitle,
      platform,
      score,
      totalMarks,
      correctCount,
      wrongCount,
      unattemptedCount,
      weakTopicIds = [],
      notes,
      takenAt,
    } = req.body;

    if (!examName || !testTitle || score === undefined || totalMarks === undefined) {
      return res.status(400).json({
        message: "examName, testTitle, score, and totalMarks are required",
      });
    }

    // Deduplicate weakTopicIds
    const uniqueWeakIds = [...new Set(weakTopicIds.filter(Boolean))];

    // Save the mock attempt
    const newMock = await MockAttempt.create({
      user: userId,
      examName,
      testTitle,
      platform,
      score,
      totalMarks,
      correctCount,
      wrongCount,
      unattemptedCount,
      weakTopicIds: uniqueWeakIds,
      notes,
      takenAt: takenAt || new Date(),
    });

    // Automatically flag tagged weak topics as "Needs Revision", mark due now, & increment weakCount
    if (uniqueWeakIds.length > 0) {
      const now = new Date();
      const bulkOps = uniqueWeakIds.map((topicId) => ({
        updateOne: {
          filter: { user: userId, topicId },
          update: {
            $set: {
              status: "Needs Revision",
              nextRevisionDate: now,
            },
            $inc: {
              weakCount: 1,
            },
            $setOnInsert: {
              rev: 0,
              lastRevised: null,
            },
          },
          upsert: true,
        },
      }));

      await TopicProgress.bulkWrite(bulkOps);
    }

    return res.status(201).json({
      mock: newMock,
      flaggedTopicsCount: uniqueWeakIds.length,
    });
  } catch (error) {
    console.error("Error saving mock attempt:", error);
    return res.status(500).json({ message: "Server error while saving mock attempt" });
  }
});

// 3. DELETE /mocks/:id — Delete a mock attempt owned by the logged-in user
router.delete("/mocks/:id", authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "User ID missing from token" });
    }

    const deleted = await MockAttempt.findOneAndDelete({
      _id: req.params.id,
      user: userId,
    });

    if (!deleted) {
      return res.status(404).json({ message: "Mock attempt not found" });
    }

    return res.status(200).json({ message: "Mock attempt deleted" });
  } catch (error) {
    console.error("Error deleting mock attempt:", error);
    return res.status(500).json({ message: "Server error while deleting mock attempt" });
  }
});

export default router;