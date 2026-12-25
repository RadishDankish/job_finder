const mongoose = require('mongoose');

const RoundSchema = new mongoose.Schema(
  {
    roundNumber: { type: Number, default: 1 },
    roundType: {
      type: String,
      default: 'Online Assessment',
    },
    platform: { type: String, default: 'HackerRank' },
    scheduledAt: { type: Date, default: null },
    deadlineAt: { type: Date, default: null },
    status: {
      type: String,
      default: 'Pending',
    },
    score: { type: String, default: '' },
    topicsAsked: { type: [String], default: [] },
    questionsLogged: { type: String, default: '' },
    selfRating: { type: Number, min: 1, max: 5, default: 3 },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

const ContactSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    role: { type: String, default: '' },
    category: {
      type: String,
      default: 'Engineer / Referral',
    },
    linkedinUrl: { type: String, default: '' },
    email: { type: String, default: '' },
    status: {
      type: String,
      default: 'Not Contacted',
    },
    lastContactedAt: { type: Date, default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

const ApplicationSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      default: null,
    },
    company: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    roleType: {
      type: String,
      enum: ['Internship', 'Full-Time'],
      default: 'Full-Time',
      index: true,
    },
    ctcBand: {
      type: String,
      enum: ['60+ LPA', '30-60 LPA', '20-30 LPA', 'Other'],
      default: 'Other',
      index: true,
    },
    workMode: {
      type: String,
      enum: ['Remote', 'Hybrid', 'Onsite'],
      default: 'Onsite',
    },
    location: {
      type: String,
      default: '',
    },
    url: {
      type: String,
      default: '',
    },
    platform: {
      type: String,
      default: 'generic',
    },
    source: {
      type: String,
      default: 'ATS Discovery',
    },
    stage: {
      type: String,
      enum: [
        'Wishlist',
        'Referral Pending',
        'Applied',
        'Online Assessment',
        'Interviewing',
        'Offer',
        'Rejected',
        'Ghosted',
      ],
      default: 'Wishlist',
      index: true,
    },
    priority: {
      type: String,
      enum: ['Dream', 'High', 'Medium', 'Low'],
      default: 'High',
    },
    matchScore: {
      type: Number,
      default: 75,
    },
    matchedSkills: {
      type: [String],
      default: [],
    },
    missingSkills: {
      type: [String],
      default: [],
    },
    appliedAt: {
      type: Date,
      default: null,
    },
    nextFollowUpAt: {
      type: Date,
      default: null,
    },
    deadlineAt: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      default: '',
    },
    description: {
      type: String,
      default: '',
    },
    resumeVariant: {
      type: String,
      default: 'Full-Stack & SDE Resume',
    },
    internshipMeta: {
      season: { type: String, default: 'Summer 2027' },
      durationWeeks: { type: Number, default: 10 },
      monthlyStipend: { type: Number, default: 0 },
      currency: { type: String, default: 'INR' },
      ppoPotential: {
        type: String,
        enum: ['High', 'Medium', 'Low', 'Unknown'],
        default: 'Unknown',
      },
      targetGradBatch: { type: String, default: '2027' },
      perks: { type: String, default: '' },
    },
    fullTimeMeta: {
      baseSalaryLPA: { type: Number, default: 0 },
      totalCtcLPA: { type: Number, default: 0 },
      bonusLPA: { type: Number, default: 0 },
      esopsLPA: { type: Number, default: 0 },
      year1InHandLPA: { type: Number, default: 0 },
      bondDetails: { type: String, default: 'None' },
      noticePeriod: { type: String, default: 'Immediate / Grad 2027' },
    },
    rounds: {
      type: [RoundSchema],
      default: [],
    },
    contacts: {
      type: [ContactSchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Application', ApplicationSchema);
