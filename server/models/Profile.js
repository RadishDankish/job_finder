const mongoose = require('mongoose');

const ProjectSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    techStack: { type: [String], default: [] },
    description: { type: String, default: '' },
  },
  { _id: true }
);

const ResumeVariantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    targetRole: { type: String, default: '' },
    fileName: { type: String, default: '' },
    skills: { type: [String], default: [] },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const ProfileSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: 'Danish Nazib Ansari',
    },
    email: {
      type: String,
      default: 'danish23180@iiitd.ac.in',
    },
    university: {
      type: String,
      default: 'Indraprastha Institute of Information Technology, Delhi (IIIT-Delhi)',
    },
    graduationYear: {
      type: Number,
      default: 2027,
    },
    targetRoles: {
      type: [String],
      default: [],
    },
    targetLocations: {
      type: [String],
      default: [],
    },
    maxExperienceYears: {
      type: Number,
      default: 0,
    },
    skills: {
      type: [String],
      default: [],
    },
    projects: {
      type: [ProjectSchema],
      default: [],
    },
    resumeVariants: {
      type: [ResumeVariantSchema],
      default: [],
    },
    cgpa: { type: String, default: '' },
    minTargetCtcLpa: { type: Number, default: 0 },
    minTargetStipendINR: { type: Number, default: 0 },
    dailyDsaGoal: { type: Number, default: 3 },
    // What the last resume import added (see services/resumeProfile.js)
    imported: {
      skills: { type: [String], default: undefined },
      projects: { type: [String], default: undefined },
      resumeVariants: { type: [String], default: undefined },
    },
    dailyAppGoal: {
      type: Number,
      default: 5,
    },
    dailyOutreachGoal: {
      type: Number,
      default: 5,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Profile', ProfileSchema);
