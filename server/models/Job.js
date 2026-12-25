const mongoose = require('mongoose');

const JobSchema = new mongoose.Schema(
  {
    stableId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    company: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    url: {
      type: String,
      required: true,
    },
    location: {
      type: String,
      default: '',
    },
    workMode: {
      type: String,
      enum: ['Remote', 'Hybrid', 'Onsite'],
      default: 'Onsite',
      index: true,
    },
    roleType: {
      type: String,
      enum: ['Internship', 'Full-Time'],
      default: 'Full-Time',
      index: true,
    },
    ctcBand: {
      type: String,
      default: 'Other',
      index: true,
    },
    approxCtcLPA: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    compensationText: {
      type: String,
      default: '',
    },
    platform: {
      type: String,
      default: 'generic',
      index: true,
    },
    postedAt: {
      type: Date,
      default: null,
    },
    firstSeen: {
      type: Date,
      default: Date.now,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
      index: true,
    },
    status: {
      type: String,
      enum: ['NEW', 'ACTIVE', 'UPDATED', 'SUSPECTED_CLOSED', 'EXPIRED'],
      default: 'NEW',
      index: true,
    },
    description: {
      type: String,
      default: '',
    },
    experienceReq: {
      type: String,
      default: '',
    },
    matchScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 50,
      index: true,
    },
    matchLevel: {
      type: String,
      enum: ['HIGH', 'MEDIUM', 'LOW'],
      default: 'LOW',
      index: true,
    },
    matchedSkills: {
      type: [String],
      default: [],
    },
    missingSkills: {
      type: [String],
      default: [],
    },
    eligibility: {
      type: String,
      default: 'eligible',
    },
    matchExplanation: {
      type: String,
      default: '',
    },
    // core | adjacent | unknown — from the shared role rules (job-agent/config/role_rules.json)
    roleTier: {
      type: String,
      default: '',
    },
    // match | ambiguous — rejected locations never reach the database
    locationStatus: {
      type: String,
      default: '',
      index: true,
    },
    locationReason: {
      type: String,
      default: '',
    },
    isTracked: {
      type: Boolean,
      default: false,
      index: true,
    },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Job', JobSchema);
