const mongoose = require('mongoose');

const CompanySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    ctcBand: {
      type: String,
      enum: ['60+ LPA', '30-60 LPA', '20-30 LPA', 'Other'],
      default: 'Other',
      index: true,
    },
    approxCtcLPA: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    careerUrl: {
      type: String,
      default: '',
    },
    linkedinUrl: {
      type: String,
      default: '',
    },
    platform: {
      type: String,
      enum: [
        'greenhouse',
        'lever',
        'ashby',
        'smartrecruiters',
        'workday',
        'workable',
        'generic',
        'unknown',
      ],
      default: 'unknown',
      index: true,
    },
    boardToken: {
      type: String,
      default: '',
    },
    priority: {
      type: String,
      enum: ['High', 'Medium', 'Low'],
      default: 'Medium',
    },
    locations: {
      type: String,
      default: '',
    },
    appliedInSheet: {
      type: Boolean,
      default: false,
    },
    referralNotes: {
      type: String,
      default: '',
    },
    sheetStatusNotes: {
      type: String,
      default: '',
    },
    jobsVisible: {
      type: String,
      default: '',
    },
    jobsCheckNotes: {
      type: String,
      default: '',
    },
    jobCount: {
      type: Number,
      default: 0,
    },
    lastScrapedAt: {
      type: Date,
      default: null,
    },
    // false = listed in the workbook's 'Not Auto-Tracked' sheet: the job agent cannot read this
    // company's careers site, so it is skipped by the scraper and checked by hand instead.
    autoTracked: {
      type: Boolean,
      default: true,
      index: true,
    },
    // true = on preferences.yaml `skip.companies`: never scraped, hidden from the website
    skipped: { type: Boolean, default: false, index: true },
    movedFromBand: { type: String, default: '' },
    notTrackedReason: { type: String, default: '' },
    whatToDo: { type: String, default: '' },
    // Your manual-check progress (kept across syncs; never overwritten from the workbook)
    manualCheck: {
      status: {
        type: String,
        enum: ['Not checked', 'No relevant roles', 'Found roles', 'Applied', 'Skip'],
        default: 'Not checked',
      },
      lastCheckedAt: { type: Date, default: null },
      notes: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Company', CompanySchema);
