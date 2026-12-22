/**
 * User & Profile Management Controller
 * TENZAL Luxury Resort - User Management Module | Student ID: 22CIS0274
 */

const userService = require('../services/userService');
const authService = require('../services/authService');
const {
  validateUpdateProfile,
  validateCreateUser,
  validateAdminUpdateUser,
  validateRoleUpdate,
  validateStatusUpdate,
} = require('../validators/userValidator');
const { parsePositiveIntId, parsePagination, extractQueryString } = require('../validators/commonValidator');
const { validateChangePassword } = require('../validators/authValidator');

/**
 * GET /api/users/profile
 */
async function getProfile(req, res, next) {
  try {
    const profile = await userService.getUserProfile(req.user.id);
    res.json({
      success: true,
      data: profile,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/users/profile
 */
async function updateProfile(req, res, next) {
  try {
    const validation = validateUpdateProfile(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.errors,
      });
    }

    const updated = await userService.updateUserProfile(req.user.id, req.body);
    res.json({
      success: true,
      message: 'Profile updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/users/change-password
 */
async function changePassword(req, res, next) {
  try {
    const validation = validateChangePassword(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.errors,
      });
    }

    const result = await authService.changePassword(req.user.id, req.body);
    res.json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/users (Admin only)
 */
async function getAllUsers(req, res, next) {
  try {
    const search = extractQueryString(req.query.search, 'search');
    const role = extractQueryString(req.query.role, 'role', { maxLength: 50 });
    const status = extractQueryString(req.query.status, 'status', { maxLength: 20 });

    let pagination = null;
    if (req.query.page !== undefined || req.query.limit !== undefined) {
      pagination = parsePagination(req.query.page ?? '1', req.query.limit ?? '20');
    }

    const result = await userService.getAllUsers({ search, role, status, pagination });

    if (pagination) {
      return res.json({
        success: true,
        total: result.total,
        count: result.users.length,
        pagination: result.pagination,
        data: result.users,
      });
    }

    res.json({
      success: true,
      total: result.users.length,
      data: result.users,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/users/:id (Admin only)
 */
async function getUserById(req, res, next) {
  try {
    const userId = parsePositiveIntId(req.params.id, 'user ID');
    const user = await userService.getUserById(userId);
    res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/users (Admin only)
 */
async function createUser(req, res, next) {
  try {
    const validation = validateCreateUser(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.errors,
      });
    }

    const user = await userService.createUser(req.body);
    res.status(201).json({
      success: true,
      message: 'User account created successfully.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/users/:id (Admin only)
 */
async function updateUser(req, res, next) {
  try {
    const userId = parsePositiveIntId(req.params.id, 'user ID');
    const validation = validateAdminUpdateUser(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.errors,
      });
    }

    const user = await userService.updateUser(userId, req.body, req.user.id);
    res.json({
      success: true,
      message: 'User updated successfully.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/users/:id/role (Admin only)
 */
async function updateUserRole(req, res, next) {
  try {
    const userId = parsePositiveIntId(req.params.id, 'user ID');
    const validation = validateRoleUpdate(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.errors,
      });
    }

    const user = await userService.updateUserRole(userId, req.body.role, req.user.id);
    res.json({
      success: true,
      message: `User role updated to ${user.role}.`,
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/users/:id/status (Admin only)
 */
async function updateUserStatus(req, res, next) {
  try {
    const userId = parsePositiveIntId(req.params.id, 'user ID');
    const validation = validateStatusUpdate(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.errors,
      });
    }

    const user = await userService.updateUserStatus(
      userId,
      req.body.is_active,
      req.user.id
    );

    res.json({
      success: true,
      message: `User account has been ${user.is_active ? 'activated' : 'deactivated'}.`,
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/users/:id (Admin only)
 */
async function deleteUser(req, res, next) {
  try {
    const userId = parsePositiveIntId(req.params.id, 'user ID');
    const result = await userService.deleteUser(userId, req.user.id);
    res.json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/users/roles
 */
async function getRoles(_req, res, next) {
  try {
    const roles = await userService.getRoles();
    res.json({
      success: true,
      data: roles,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserRole,
  updateUserStatus,
  deleteUser,
  getRoles,
};
