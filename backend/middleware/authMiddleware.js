// Import jsonwebtoken
import jwt from "jsonwebtoken";
import User from "../models/User.js";

// ========================================
// 🔐 AUTH MIDDLEWARE
// ========================================
// Reads the JWT from the HttpOnly cookie ("token") instead of the
// Authorization header. This prevents XSS-based token theft since
// the cookie is not accessible to JavaScript.
export const protect = (req, res, next) => {
    try {
        // -------------------------------
        // GET TOKEN FROM HTTPONLY COOKIE OR BEARER HEADER
        // -------------------------------
        let token = req.cookies?.token;

        if (!token && req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
            token = req.headers.authorization.split(" ")[1];
        }

        // -------------------------------
        // IF TOKEN NOT FOUND
        // -------------------------------
        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, no token",
            });
        }

        // -------------------------------
        // VERIFY TOKEN
        // -------------------------------
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Attach user data to request
        req.user = decoded;

        // Continue to next middleware/controller
        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Not authorized, token failed",
        });
    }
};

// ========================================
// 🛡️ ADMINISTRATOR AUTHORIZATION MIDDLEWARE
// ========================================
// Ensures that the authenticated user possesses administrator privileges,
// either through JWT claims (e.g. role: 'admin' | 'administrator')
// or verified in the User database (role or admin email).
export const adminOnly = async (req, res, next) => {
    try {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, no user context",
            });
        }

        // Fast-path: Check role in verified JWT claims
        if (req.user.role) {
            const role = String(req.user.role).trim().toLowerCase();
            if (role === "admin" || role === "administrator") {
                return next();
            }
            return res.status(403).json({
                success: false,
                message: "Access denied. Administrator privileges required.",
            });
        }

        // Database lookup: Check role or admin email in User collection
        const user = await User.findById(req.user.id);
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, user not found",
            });
        }

        const adminEmail = (process.env.ADMIN_EMAIL || "esubalew392@gmail.com").trim().toLowerCase();
        const isEmailAdmin = user.email && user.email.trim().toLowerCase() === adminEmail;
        const role = (user.role || "").trim().toLowerCase();
        const isRoleAdmin = role === "admin" || role === "administrator";

        if (isRoleAdmin || isEmailAdmin) {
            req.user.role = user.role || "Administrator";
            req.user.email = user.email;
            return next();
        }

        return res.status(403).json({
            success: false,
            message: "Access denied. Administrator privileges required.",
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Authorization check error",
            error: error.message,
        });
    }
};

// Export middleware
export default protect;