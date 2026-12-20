import jwt from "jsonwebtoken";

const authMiddleware = (req, res, next) => {
  try {
    // 1. Read the Authorization header ("Bearer <token>")
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Access denied. No token provided." });
    }

    // 2. Extract the token string after "Bearer "
    const token = authHeader.split(" ")[1];

    // 3. Verify token using the exact same secret key used in /auth/login
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 4. Attach decoded payload (e.g., { id: user._id }) to req.user
    req.user = decoded;

    next();
  } catch (error) {
    console.error("JWT verify error:", error.message);
    return res.status(401).json({ message: "Invalid or expired token." });
  }
};

export default authMiddleware;