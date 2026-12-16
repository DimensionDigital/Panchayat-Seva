/** Fictional records for the internal demonstration. These are not government records. */

export const DATA_ORIGIN = "synthetic_demonstration";
export const NOTICE_VERSION = "demo-notice-v1";

export interface Localized {
  en: string;
  or: string;
}

export interface SchemeQuestion {
  id: string;
  prompt: Localized;
  options: { id: string; label: Localized }[];
}

export interface SchemeRule {
  questionId: string;
  equals: string;
  label: Localized;
}

export const districts = [
  {
    id: "dist-khordha",
    nameEn: "Khordha",
    nameOr: "ଖୋର୍ଦ୍ଧା",
    listTitleEn: "Khordha",
    listTitleOr: "ଖୋର୍ଦ୍ଧା",
  },
];

export const blocks = [
  {
    id: "block-bbsr",
    districtId: "dist-khordha",
    nameEn: "Bhubaneswar Block",
    nameOr: "ଭୁବନେଶ୍ୱର ବ୍ଲକ",
    listTitleEn: "Bhubaneswar Block",
    listTitleOr: "ଭୁବନେଶ୍ୱର ବ୍ଲକ",
    noteEn: "This is Bhubaneswar Block, not Bhubaneswar Municipal Corporation.",
    noteOr: "ଏହା ଭୁବନେଶ୍ୱର ବ୍ଲକ, ଭୁବନେଶ୍ୱର ମ୍ୟୁନିସିପାଲ କର୍ପୋରେସନ ନୁହେଁ।",
  },
];

export const gramPanchayats = [
  {
    id: "gp-haripur",
    blockId: "block-bbsr",
    nameEn: "Haripur Gram Panchayat",
    nameOr: "ହରିପୁର ଗ୍ରାମ ପଞ୍ଚାୟତ",
    listTitleEn: "Haripur GP",
    listTitleOr: "ହରିପୁର",
  },
  {
    id: "gp-niladri",
    blockId: "block-bbsr",
    nameEn: "Niladri Gram Panchayat",
    nameOr: "ନୀଳାଦ୍ରି ଗ୍ରାମ ପଞ୍ଚାୟତ",
    listTitleEn: "Niladri GP",
    listTitleOr: "ନୀଳାଦ୍ରି",
  },
];

export const villages = [
  { id: "vil-haripur", gramPanchayatId: "gp-haripur", nameEn: "Haripur", nameOr: "ହରିପୁର", listTitleEn: "Haripur", listTitleOr: "ହରିପୁର" },
  { id: "vil-kantabada", gramPanchayatId: "gp-haripur", nameEn: "Kantabada", nameOr: "କଣ୍ଟାବଡ଼ା", listTitleEn: "Kantabada", listTitleOr: "କଣ୍ଟାବଡ଼ା" },
  { id: "vil-niladri", gramPanchayatId: "gp-niladri", nameEn: "Niladri", nameOr: "ନୀଳାଦ୍ରି", listTitleEn: "Niladri", listTitleOr: "ନୀଳାଦ୍ରି" },
  { id: "vil-barimunda", gramPanchayatId: "gp-niladri", nameEn: "Barimunda", nameOr: "ବାରିମୁଣ୍ଡା", listTitleEn: "Barimunda", listTitleOr: "ବାରିମୁଣ୍ଡା" },
];

/** Household demonstration set: DEMO-1001..1004 share the same registered mobile. */
export const HOUSEHOLD_MOBILE = "919800000001";

export const citizens = [
  {
    code: "DEMO-1001",
    fullNameEn: "Smt. Anjali Nayak",
    fullNameOr: "ଶ୍ରୀମତୀ ଅଞ୍ଜଳି ନାୟକ",
    careOfEn: "W/o Shri Ramesh Nayak",
    careOfOr: "ଶ୍ରୀ ରମେଶ ନାୟକଙ୍କ ପତ୍ନୀ",
    villageId: "vil-haripur",
    registeredMobile: HOUSEHOLD_MOBILE,
  },
  {
    code: "DEMO-1002",
    fullNameEn: "Shri Bikash Behera",
    fullNameOr: "ଶ୍ରୀ ବିକାଶ ବେହେରା",
    careOfEn: "S/o Shri Hari Behera",
    careOfOr: "ଶ୍ରୀ ହରି ବେହେରାଙ୍କ ପୁଅ",
    villageId: "vil-niladri",
    registeredMobile: HOUSEHOLD_MOBILE,
  },
  {
    code: "DEMO-1003",
    fullNameEn: "Smt. Chhaya Mohanty",
    fullNameOr: "ଶ୍ରୀମତୀ ଛାୟା ମହାନ୍ତି",
    careOfEn: "D/o Smt. Mina Mohanty",
    careOfOr: "ଶ୍ରୀମତୀ ମୀନା ମହାନ୍ତିଙ୍କ ଝିଅ",
    villageId: "vil-kantabada",
    registeredMobile: HOUSEHOLD_MOBILE,
  },
  {
    code: "DEMO-1004",
    fullNameEn: "Shri Suresh Nayak",
    fullNameOr: "ଶ୍ରୀ ସୁରେଶ ନାୟକ",
    careOfEn: "S/o Shri Ramesh Nayak",
    careOfOr: "ଶ୍ରୀ ରମେଶ ନାୟକଙ୍କ ପୁଅ",
    villageId: "vil-haripur",
    registeredMobile: HOUSEHOLD_MOBILE,
  },
];

const yesNoUnknown = [
  { id: "yes", label: { en: "Yes", or: "ହଁ" } },
  { id: "no", label: { en: "No", or: "ନା" } },
  { id: "unknown", label: { en: "Not sure", or: "ଜଣା ନାହିଁ" } },
];

export const schemes = [
  {
    id: "sch-housing",
    code: "DEMO-HSG-01",
    nameEn: "Housing help",
    nameOr: "ଗୃହ ସହାୟତା",
    listTitleEn: "Housing help",
    listTitleOr: "ଗୃହ ସହାୟତା",
    descriptionEn: "Rural housing check in this service. This is not a government scheme and not PMAY policy.",
    descriptionOr: "ଏହି ସେବାର ଗ୍ରାମୀଣ ଗୃହ ଯାଞ୍ଚ। ଏହା ସରକାରୀ ଯୋଜନା ନୁହେଁ।",
    version: 1,
    questions: [
      {
        id: "pucca_house",
        prompt: {
          en: "Does this household already have a pucca house?",
          or: "ଏହି ପରିବାର ପାଖରେ ପକ୍କା ଘର ଅଛି କି?",
        },
        options: yesNoUnknown,
      },
      {
        id: "income_band",
        prompt: {
          en: "Is this household marked below the income threshold?",
          or: "ଏହି ପରିବାର ଆୟ ସୀମା ତଳେ ଚିହ୍ନିତ କି?",
        },
        options: [
          { id: "below", label: { en: "Below", or: "ତଳେ" } },
          { id: "above", label: { en: "Above", or: "ଉପରେ" } },
          { id: "unknown", label: { en: "Not sure", or: "ଜଣା ନାହିଁ" } },
        ],
      },
      {
        id: "residence",
        prompt: {
          en: "Is this residence in a Gram Panchayat village?",
          or: "ଏହି ବାସସ୍ଥାନ ଗ୍ରାମ ପଞ୍ଚାୟତ ଗାଁରେ କି?",
        },
        options: [
          { id: "rural", label: { en: "Village", or: "ଗାଁ" } },
          { id: "urban", label: { en: "Urban ward", or: "ସହର ୱାର୍ଡ" } },
          { id: "unknown", label: { en: "Not sure", or: "ଜଣା ନାହିଁ" } },
        ],
      },
    ] satisfies SchemeQuestion[],
    rules: [
      {
        questionId: "pucca_house",
        equals: "no",
        label: {
          en: "Household does not already have a pucca house",
          or: "ପରିବାର ପାଖରେ ପକ୍କା ଘର ନାହିଁ",
        },
      },
      {
        questionId: "income_band",
        equals: "below",
        label: { en: "Income is below the threshold", or: "ଆୟ ସୀମା ତଳେ" },
      },
      {
        questionId: "residence",
        equals: "rural",
        label: { en: "Residence is in a village", or: "ବାସସ୍ଥାନ ଗାଁରେ" },
      },
    ] satisfies SchemeRule[],
  },
  {
    id: "sch-employment",
    code: "DEMO-EMP-01",
    nameEn: "Employment help",
    nameOr: "ନିଯୁକ୍ତି ସହାୟତା",
    listTitleEn: "Employment help",
    listTitleOr: "ନିଯୁକ୍ତି ସହାୟ",
    descriptionEn: "Rural employment check in this service. This is not a government scheme and not MGNREGA policy.",
    descriptionOr: "ଏହି ସେବାର ଗ୍ରାମୀଣ ନିଯୁକ୍ତି ଯାଞ୍ଚ। ଏହା ସରକାରୀ ଯୋଜନା ନୁହେଁ।",
    version: 1,
    questions: [
      {
        id: "willing",
        prompt: {
          en: "Is the applicant willing to do unskilled work?",
          or: "ଆବେଦକ ଅକୁଶଳ କାମ ପାଇଁ ସମ୍ମତ କି?",
        },
        options: yesNoUnknown,
      },
      {
        id: "adult",
        prompt: {
          en: "Is the applicant marked as an adult?",
          or: "ଆବେଦକ ବୟସ୍କ ଭାବେ ଚିହ୍ନିତ କି?",
        },
        options: yesNoUnknown,
      },
      {
        id: "already",
        prompt: {
          en: "Does another member of the household already hold this benefit?",
          or: "ପରିବାରର ଅନ୍ୟ ସଦସ୍ୟ ଏହି ଲାଭ ପାଇଛନ୍ତି କି?",
        },
        options: yesNoUnknown,
      },
    ] satisfies SchemeQuestion[],
    rules: [
      { questionId: "willing", equals: "yes", label: { en: "Willing to do the work", or: "କାମ ପାଇଁ ସମ୍ମତ" } },
      { questionId: "adult", equals: "yes", label: { en: "Marked as an adult", or: "ବୟସ୍କ ଭାବେ ଚିହ୍ନିତ" } },
      {
        questionId: "already",
        equals: "no",
        label: { en: "No other member already holds the benefit", or: "ଅନ୍ୟ ସଦସ୍ୟ ଲାଭ ପାଇନାହାନ୍ତି" },
      },
    ] satisfies SchemeRule[],
  },
  {
    id: "sch-water",
    code: "DEMO-WAT-01",
    nameEn: "Drinking water",
    nameOr: "ପାନୀୟ ଜଳ",
    listTitleEn: "Drinking water",
    listTitleOr: "ପାନୀୟ ଜଳ",
    descriptionEn: "Drinking-water check in this service. This is not a government scheme and not Jal Jeevan Mission policy.",
    descriptionOr: "ଏହି ସେବାର ପାନୀୟ ଜଳ ଯାଞ୍ଚ। ଏହା ସରକାରୀ ଯୋଜନା ନୁହେଁ।",
    version: 1,
    questions: [
      {
        id: "no_tap",
        prompt: {
          en: "Is this habitation marked as having no functional tap?",
          or: "ଏହି ବସତିରେ କାମ କରୁଥିବା ଟ୍ୟାପ ନାହିଁ ବୋଲି ଚିହ୍ନିତ କି?",
        },
        options: yesNoUnknown,
      },
      {
        id: "in_village",
        prompt: {
          en: "Is this household in the village?",
          or: "ଏହି ପରିବାର ଗାଁରେ ଅଛି କି?",
        },
        options: yesNoUnknown,
      },
    ] satisfies SchemeQuestion[],
    rules: [
      { questionId: "no_tap", equals: "yes", label: { en: "Habitation has no functional tap", or: "ବସତିରେ କାମ କରୁଥିବା ଟ୍ୟାପ ନାହିଁ" } },
      { questionId: "in_village", equals: "yes", label: { en: "Household is in the village", or: "ପରିବାର ଗାଁରେ" } },
    ] satisfies SchemeRule[],
  },
];

export const facilities = [
  {
    code: "housing",
    nameEn: "Housing benefit",
    nameOr: "ଗୃହ ଲାଭ",
    descriptionEn: "Housing benefit records held in this service",
    descriptionOr: "ଏହି ସେବାର ଗୃହ ଲାଭ ରେକର୍ଡ",
    available: true,
  },
  {
    code: "employment",
    nameEn: "Employment benefit",
    nameOr: "ନିଯୁକ୍ତି ଲାଭ",
    descriptionEn: "Employment benefit records held in this service",
    descriptionOr: "ଏହି ସେବାର ନିଯୁକ୍ତି ଲାଭ ରେକର୍ଡ",
    available: true,
  },
  {
    code: "drinking_water",
    nameEn: "Drinking water",
    nameOr: "ପାନୀୟ ଜଳ",
    descriptionEn: "Drinking-water records held in this service",
    descriptionOr: "ଏହି ସେବାର ପାନୀୟ ଜଳ ରେକର୍ଡ",
    available: true,
  },
  {
    code: "legacy_pension",
    nameEn: "Legacy pension",
    nameOr: "ପୁରୁଣା ପେନ୍ସନ",
    descriptionEn: "This check is not available",
    descriptionOr: "ଏହି ଯାଞ୍ଚ ଉପଲବ୍ଧ ନୁହେଁ",
    available: false,
  },
];

export const applications = [
  {
    reference: "APP-1001-HSG",
    citizenCode: "DEMO-1001",
    schemeId: "sch-housing",
    status: "approved" as const,
    remarksEn: "Approval recorded for the housing file.",
    remarksOr: "ଗୃହ ଫାଇଲ ପାଇଁ ଅନୁମୋଦନ ଲେଖାଯାଇଛି।",
    submittedAt: "2026-01-12T06:30:00.000Z",
    updatedAt: "2026-02-02T06:30:00.000Z",
  },
  {
    reference: "APP-1001-EMP",
    citizenCode: "DEMO-1001",
    schemeId: "sch-employment",
    status: "submitted" as const,
    remarksEn: "File received. No field visit is recorded.",
    remarksOr: "ଫାଇଲ ଗ୍ରହଣ କରାଯାଇଛି। କ୍ଷେତ୍ର ଯାଞ୍ଚ ଦେଖାଯାଇ ନାହିଁ।",
    submittedAt: "2026-03-01T06:30:00.000Z",
    updatedAt: "2026-03-01T06:30:00.000Z",
  },
  {
    reference: "APP-1002-WAT",
    citizenCode: "DEMO-1002",
    schemeId: "sch-water",
    status: "under_verification" as const,
    remarksEn: "File is under verification.",
    remarksOr: "ଫାଇଲ ଯାଞ୍ଚରେ ଅଛି।",
    submittedAt: "2026-02-14T06:30:00.000Z",
    updatedAt: "2026-02-20T06:30:00.000Z",
  },
  {
    reference: "APP-1002-HSG",
    citizenCode: "DEMO-1002",
    schemeId: "sch-housing",
    status: "rejected" as const,
    remarksEn: "The criteria were not met.",
    remarksOr: "ମାନଦଣ୍ଡ ପୂରଣ ହୋଇନାହିଁ।",
    submittedAt: "2025-11-03T06:30:00.000Z",
    updatedAt: "2025-12-01T06:30:00.000Z",
  },
  {
    reference: "APP-1002-EMP",
    citizenCode: "DEMO-1002",
    schemeId: "sch-employment",
    status: "completed" as const,
    remarksEn: "Employment file is marked completed.",
    remarksOr: "ନିଯୁକ୍ତି ଫାଇଲ ସମାପ୍ତ ଭାବେ ଚିହ୍ନିତ।",
    submittedAt: "2025-06-01T06:30:00.000Z",
    updatedAt: "2025-09-01T06:30:00.000Z",
  },
  {
    reference: "APP-1003-HSG",
    citizenCode: "DEMO-1003",
    schemeId: "sch-housing",
    status: "submitted" as const,
    remarksEn: "This file belongs to another profile.",
    remarksOr: "ଏହି ଫାଇଲ ଅନ୍ୟ ପ୍ରୋଫାଇଲର।",
    submittedAt: "2026-04-01T06:30:00.000Z",
    updatedAt: "2026-04-01T06:30:00.000Z",
  },
];

export const benefits = [
  {
    citizenCode: "DEMO-1001",
    facilityCode: "housing",
    reference: "BEN-HSG-1001",
    deliveryStatus: "delivered",
    deliveredOn: "2024-11-02",
    notesEn: "Housing assistance is marked delivered.",
    notesOr: "ଗୃହ ସହାୟତା ବିତରଣ ହୋଇଥିବା ଭାବେ ଚିହ୍ନିତ।",
  },
  {
    citizenCode: "DEMO-1002",
    facilityCode: "drinking_water",
    reference: "BEN-WAT-1002",
    deliveryStatus: "delivered",
    deliveredOn: "2025-01-15",
    notesEn: "Tap connection is marked delivered.",
    notesOr: "ଟ୍ୟାପ ସଂଯୋଗ ବିତରଣ ହୋଇଥିବା ଭାବେ ଚିହ୍ନିତ।",
  },
  {
    citizenCode: "DEMO-1003",
    facilityCode: "employment",
    reference: "BEN-EMP-1003",
    deliveryStatus: "delivered",
    deliveredOn: "2025-08-19",
    notesEn: "Employment benefit is marked delivered.",
    notesOr: "ନିଯୁକ୍ତି ଲାଭ ବିତରଣ ହୋଇଥିବା ଭାବେ ଚିହ୍ନିତ।",
  },
];

export const authorities = [
  {
    id: "auth-block-dev",
    nameEn: "Block Development Office",
    nameOr: "ବ୍ଲକ ବିକାଶ କାର୍ଯ୍ୟାଳୟ",
    categories: ["drinking_water", "sanitation"],
  },
  {
    id: "auth-rural-works",
    nameEn: "Rural Works Cell",
    nameOr: "ଗ୍ରାମୀଣ ନିର୍ମାଣ କୋଷ",
    categories: ["rural_infrastructure"],
  },
  {
    id: "auth-scheme-cell",
    nameEn: "Scheme Help Cell",
    nameOr: "ଯୋଜନା ସହାୟତା କୋଷ",
    categories: ["scheme_complaint"],
  },
  {
    id: "auth-gp",
    nameEn: "Gram Panchayat Office",
    nameOr: "ଗ୍ରାମ ପଞ୍ଚାୟତ କାର୍ଯ୍ୟାଳୟ",
    categories: ["other"],
  },
];

export const grievanceCategories = [
  "drinking_water",
  "rural_infrastructure",
  "scheme_complaint",
  "sanitation",
  "other",
] as const;

export type GrievanceCategory = (typeof grievanceCategories)[number];

export function authorityForCategory(category: string): string {
  return authorities.find((item) => item.categories.includes(category))?.id ?? "auth-gp";
}

export function citizenByCode(code: string) {
  return citizens.find((item) => item.code === code) ?? null;
}

export function schemeById(id: string) {
  return schemes.find((item) => item.id === id) ?? null;
}
