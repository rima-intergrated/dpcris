import mongoose from "mongoose";
import { PERMISSION_VALUES, USER_ROLE_VALUES } from "../utils/constants.js";

/**
 * Database-backed role permission bundles (flexible permissions control).
 * One document per editable role; absence of a document means "use the
 * code defaults in ROLE_PERMISSIONS". MACRA_ADMIN never gets a document —
 * it always has every permission (see rolePermissions.service.js).
 */
const rolePermissionSchema = new mongoose.Schema(
  {
    role: { type: String, enum: USER_ROLE_VALUES, required: true, unique: true, index: true },
    permissions: {
      type: [{ type: String, enum: PERMISSION_VALUES }],
      default: [],
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export const RolePermission = mongoose.model("RolePermission", rolePermissionSchema);
