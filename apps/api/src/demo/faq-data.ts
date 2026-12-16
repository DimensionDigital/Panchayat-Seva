export type FaqPublishStatus = "draft" | "approved" | "published" | "archived";

export interface FaqCategorySeed {
  id: string;
  sortOrder: number;
  titleEn: string;
  titleOr: string;
}

export interface FaqEntrySeed {
  id: string;
  categoryId: string;
  sortOrder: number;
  questionEn: string;
  questionOr: string;
  listTitleEn: string;
  listTitleOr: string;
  answerEn: string | null;
  answerOr: string | null;
  aliases: string[];
  keywords: string[];
  authRequired: boolean;
  relatedWorkflow: string | null;
  status: FaqPublishStatus;
}

export const faqCategories: FaqCategorySeed[] = [
  { id: "cat-registration", sortOrder: 1, titleEn: "Registration & Profile", titleOr: "ପଞ୍ଜିକରଣ ଓ ପ୍ରୋଫାଇଲ୍" },
  { id: "cat-schemes", sortOrder: 2, titleEn: "Schemes & Eligibility", titleOr: "ଯୋଜନା ଓ ଯୋଗ୍ୟତା" },
  { id: "cat-application", sortOrder: 3, titleEn: "Application & Benefits", titleOr: "ଆବେଦନ ଓ ଲାଭ" },
  { id: "cat-grievance", sortOrder: 4, titleEn: "Public Grievance", titleOr: "ସାର୍ବଜନୀନ ଅଭିଯୋଗ" },
  { id: "cat-panchayat", sortOrder: 5, titleEn: "Panchayat & Local", titleOr: "ପଞ୍ଚାୟତ ଓ ସ୍ଥାନୀୟ" },
  { id: "cat-chatbot", sortOrder: 6, titleEn: "Chatbot & Support", titleOr: "ଚାଟବଟ୍ ଓ ସହାୟତା" },
];

const pending = null;

function entry(
  partial: Omit<FaqEntrySeed, "status" | "answerEn" | "answerOr"> & {
    answerEn?: string | null;
    answerOr?: string | null;
    status?: FaqPublishStatus;
  },
): FaqEntrySeed {
  const published = Boolean(partial.answerEn && partial.answerOr);
  return {
    ...partial,
    answerEn: partial.answerEn ?? pending,
    answerOr: partial.answerOr ?? pending,
    status: partial.status ?? (published ? "published" : "draft"),
  };
}

/** All 33 department FAQ questions. Odia wording flagged for human review. */
export const faqEntries: FaqEntrySeed[] = [
  entry({
    id: "faq-01",
    categoryId: "cat-registration",
    sortOrder: 1,
    questionEn: "How can I register with the Panchayati Raj Department chatbot?",
    questionOr: "ପଞ୍ଚାୟତୀ ରାଜ ବିଭାଗ ଚାଟବଟ୍‌ରେ ମୁଁ କିପରି ପଞ୍ଜିକରଣ କରିବି?",
    listTitleEn: "How to register",
    listTitleOr: "ପଞ୍ଜିକରଣ କିପରି",
    aliases: ["how to register", "register chatbot", "sign up", "ପଞ୍ଜିକରଣ"],
    keywords: ["register", "registration", "sign up", "ପଞ୍ଜିକରଣ"],
    authRequired: false,
    relatedWorkflow: "register",
    answerEn:
      "Send Hi, choose your language, agree to the notice, then select Continue Registration and enter your Citizen ID (for example DEMO-1001). Do not send an Aadhaar number.",
    answerOr:
      "Hi ପଠାନ୍ତୁ, ଭାଷା ବାଛନ୍ତୁ, ସୂଚନାରେ ସହମତ ହୁଅନ୍ତୁ, ତାପରେ ପଞ୍ଜିକରଣ ଜାରି ରଖନ୍ତୁ ବାଛି ନାଗରିକ ସଂଖ୍ୟା (ଯେପରି DEMO-1001) ଲେଖନ୍ତୁ। ଆଧାର ସଂଖ୍ୟା ପଠାନ୍ତୁ ନାହିଁ।",
  }),
  entry({
    id: "faq-02",
    categoryId: "cat-registration",
    sortOrder: 2,
    questionEn: "What is the Unique ID / Aadhaar Card ID required for registration?",
    questionOr: "ପଞ୍ଜିକରଣ ପାଇଁ କେଉଁ Unique ID / ଆଧାର ଆବଶ୍ୟକ?",
    listTitleEn: "Which ID to use",
    listTitleOr: "କେଉଁ ID ବ୍ୟବହାର",
    aliases: ["unique id", "aadhaar for registration", "citizen id"],
    keywords: ["unique", "aadhaar", "citizen id", "demo"],
    authRequired: false,
    relatedWorkflow: "register",
    answerEn:
      "This pilot uses a Citizen ID such as DEMO-1001. Government identity numbers including Aadhaar are not accepted in this chatbot.",
    answerOr:
      "ଏହି ପାଇଲଟ୍‌ରେ DEMO-1001 ପରି ନାଗରିକ ସଂଖ୍ୟା ବ୍ୟବହୃତ ହୁଏ। ଆଧାର ସହିତ ସରକାରୀ ପରିଚୟ ସଂଖ୍ୟା ଗ୍ରହଣ କରାଯାଏ ନାହିଁ।",
  }),
  entry({
    id: "faq-03",
    categoryId: "cat-registration",
    sortOrder: 3,
    questionEn: "Why are my applicant details not showing after entering my ID?",
    questionOr: "ID ଦେବା ପରେ ମୋ ବିବରଣୀ କାହିଁକି ଦେଖାଯାଉ ନାହିଁ?",
    listTitleEn: "Details not showing",
    listTitleOr: "ବିବରଣୀ ଦେଖାଯାଉନି",
    aliases: ["details not found", "id not working", "cannot find my record"],
    keywords: ["details", "not showing", "not found", "id"],
    authRequired: false,
    relatedWorkflow: "register",
  }),
  entry({
    id: "faq-04",
    categoryId: "cat-registration",
    sortOrder: 4,
    questionEn: "How can I correct my name, mobile number, or address in department records?",
    questionOr: "ବିଭାଗ ରେକର୍ଡରେ ନାମ, ମୋବାଇଲ୍ କିମ୍ବା ଠିକଣା କିପରି ସଂଶୋଧନ କରିବି?",
    listTitleEn: "Correct my details",
    listTitleOr: "ବିବରଣୀ ସଂଶୋଧନ",
    aliases: ["correct name", "change address", "update profile"],
    keywords: ["correct", "name", "address", "mobile", "update"],
    authRequired: false,
    relatedWorkflow: "help",
  }),
  entry({
    id: "faq-05",
    categoryId: "cat-registration",
    sortOrder: 5,
    questionEn: "How can I update my registered mobile number?",
    questionOr: "ପଞ୍ଜିକୃତ ମୋବାଇଲ୍ ନମ୍ବର କିପରି ଅପଡେଟ୍ କରିବି?",
    listTitleEn: "Update mobile number",
    listTitleOr: "ମୋବାଇଲ୍ ଅପଡେଟ୍",
    aliases: ["change mobile", "new whatsapp number", "update phone"],
    keywords: ["mobile", "phone", "whatsapp", "number"],
    authRequired: false,
    relatedWorkflow: "help",
  }),
  entry({
    id: "faq-06",
    categoryId: "cat-schemes",
    sortOrder: 1,
    questionEn: "What schemes and facilities are available through the Panchayati Raj Department?",
    questionOr: "ପଞ୍ଚାୟତୀ ରାଜ ବିଭାଗ ମାଧ୍ୟମରେ କେଉଁ ଯୋଜନା ଓ ସୁବିଧା ଉପଲବ୍ଧ?",
    listTitleEn: "Available schemes",
    listTitleOr: "ଉପଲବ୍ଧ ଯୋଜନା",
    aliases: ["list of schemes", "what schemes", "facilities available"],
    keywords: ["scheme", "facility", "available", "ଯୋଜନା"],
    authRequired: false,
    relatedWorkflow: "eligibility",
    answerEn:
      "Use Scheme Eligibility in the main menu to see schemes configured in this pilot service. Results here are guidance only, not official government policy.",
    answerOr:
      "ମୁଖ୍ୟ ମେନୁରେ ଯୋଜନା ଯୋଗ୍ୟତା ବାଛି ଏହି ପାଇଲଟ୍‌ରେ ଥିବା ଯୋଜନା ଦେଖନ୍ତୁ। ଏଠାରେ ଫଳାଫଳ କେବଳ ମାର୍ଗଦର୍ଶନ; ସରକାରୀ ନୀତି ନୁହେଁ।",
  }),
  entry({
    id: "faq-07",
    categoryId: "cat-schemes",
    sortOrder: 2,
    questionEn: "Who is eligible to apply for a particular scheme?",
    questionOr: "ଏକ ନିର୍ଦ୍ଦିଷ୍ଟ ଯୋଜନା ପାଇଁ କିଏ ଯୋଗ୍ୟ?",
    listTitleEn: "Who is eligible",
    listTitleOr: "କିଏ ଯୋଗ୍ୟ",
    aliases: ["eligibility criteria", "who can apply"],
    keywords: ["eligible", "eligibility", "criteria"],
    authRequired: false,
    relatedWorkflow: "eligibility",
  }),
  entry({
    id: "faq-08",
    categoryId: "cat-schemes",
    sortOrder: 3,
    questionEn: "What documents are required to apply for this scheme?",
    questionOr: "ଏହି ଯୋଜନା ପାଇଁ କେଉଁ ଦସ୍ତାବିଜ ଦରକାର?",
    listTitleEn: "Required documents",
    listTitleOr: "ଆବଶ୍ୟକ ଦସ୍ତାବିଜ",
    aliases: ["documents needed", "what papers"],
    keywords: ["document", "papers", "required"],
    authRequired: false,
    relatedWorkflow: "help",
  }),
  entry({
    id: "faq-09",
    categoryId: "cat-schemes",
    sortOrder: 4,
    questionEn: "How can I check whether I am eligible?",
    questionOr: "ମୁଁ ଯୋଗ୍ୟ କି ନାହିଁ କିପରି ଯାଞ୍ଚ କରିବି?",
    listTitleEn: "Check eligibility",
    listTitleOr: "ଯୋଗ୍ୟତା ଯାଞ୍ଚ",
    aliases: ["am i eligible", "check eligibility"],
    keywords: ["check", "eligible", "eligibility"],
    authRequired: false,
    relatedWorkflow: "eligibility",
    answerEn:
      "Open Scheme Eligibility from the main menu, choose a scheme, and answer the questions. The result is guidance in this service, not an official eligibility determination.",
    answerOr:
      "ମୁଖ୍ୟ ମେନୁରୁ ଯୋଜନା ଯୋଗ୍ୟତା ଖୋଲନ୍ତୁ, ଯୋଜନା ବାଛନ୍ତୁ ଓ ପ୍ରଶ୍ନର ଉତ୍ତର ଦିଅନ୍ତୁ। ଫଳାଫଳ ଏହି ସେବାର ମାର୍ଗଦର୍ଶନ; ଆଧିକାରିକ ଯୋଗ୍ୟତା ନିର୍ଣ୍ଣୟ ନୁହେଁ।",
  }),
  entry({
    id: "faq-10",
    categoryId: "cat-schemes",
    sortOrder: 5,
    questionEn: "Can I apply for more than one scheme?",
    questionOr: "ମୁଁ ଏକାଧିକ ଯୋଜନା ପାଇଁ ଆବେଦନ କରିପାରିବି କି?",
    listTitleEn: "Multiple schemes",
    listTitleOr: "ଏକାଧିକ ଯୋଜନା",
    aliases: ["apply multiple schemes", "more than one scheme"],
    keywords: ["multiple", "more than one", "schemes"],
    authRequired: false,
    relatedWorkflow: "help",
  }),
  entry({
    id: "faq-11",
    categoryId: "cat-schemes",
    sortOrder: 6,
    questionEn: "Can I apply again if I have already received the same benefit?",
    questionOr: "ସମାନ ଲାଭ ପାଇସାରିଲେ ପୁଣି ଆବେଦନ କରିପାରିବି କି?",
    listTitleEn: "Apply again after benefit",
    listTitleOr: "ଲାଭ ପରେ ପୁଣି",
    aliases: ["reapply same benefit", "already received benefit"],
    keywords: ["again", "reapply", "benefit", "received"],
    authRequired: false,
    relatedWorkflow: "benefit",
  }),
  entry({
    id: "faq-12",
    categoryId: "cat-application",
    sortOrder: 1,
    questionEn: "How can I apply for a scheme or facility?",
    questionOr: "ଯୋଜନା କିମ୍ବା ସୁବିଧା ପାଇଁ କିପରି ଆବେଦନ କରିବି?",
    listTitleEn: "How to apply",
    listTitleOr: "ଆବେଦନ କିପରି",
    aliases: ["how to apply", "submit application"],
    keywords: ["apply", "application", "facility"],
    authRequired: false,
    relatedWorkflow: "help",
  }),
  entry({
    id: "faq-13",
    categoryId: "cat-application",
    sortOrder: 2,
    questionEn: "How can I check my application status?",
    questionOr: "ମୋ ଆବେଦନ ସ୍ଥିତି କିପରି ଯାଞ୍ଚ କରିବି?",
    listTitleEn: "Application status",
    listTitleOr: "ଆବେଦନ ସ୍ଥିତି",
    aliases: ["check application", "my application status"],
    keywords: ["application", "status", "check"],
    authRequired: true,
    relatedWorkflow: "application",
    answerEn:
      "After registration, open Application Status from the main menu to view applications linked to your Citizen ID in this service.",
    answerOr:
      "ପଞ୍ଜିକରଣ ପରେ ମୁଖ୍ୟ ମେନୁରୁ ଆବେଦନ ସ୍ଥିତି ଖୋଲି ଆପଣଙ୍କ ନାଗରିକ ସଂଖ୍ୟା ସହ ଲିଙ୍କ୍ ହୋଇଥିବା ଆବେଦନ ଦେଖନ୍ତୁ।",
  }),
  entry({
    id: "faq-14",
    categoryId: "cat-application",
    sortOrder: 3,
    questionEn: "What does 'Pending for Verification' mean?",
    questionOr: "'Pending for Verification' ର ଅର୍ଥ କଣ?",
    listTitleEn: "Pending verification",
    listTitleOr: "ଯାଞ୍ଚ ଅପେକ୍ଷାରେ",
    aliases: ["under verification", "pending verification meaning"],
    keywords: ["pending", "verification", "under verification"],
    authRequired: false,
    relatedWorkflow: "application",
  }),
  entry({
    id: "faq-15",
    categoryId: "cat-application",
    sortOrder: 4,
    questionEn: "Why has my application been rejected?",
    questionOr: "ମୋ ଆବେଦନ କାହିଁକି ପ୍ରତ୍ୟାଖ୍ୟାନ ହେଲା?",
    listTitleEn: "Why rejected",
    listTitleOr: "କାହିଁକି ପ୍ରତ୍ୟାଖ୍ୟାନ",
    aliases: ["application rejected", "why rejected"],
    keywords: ["rejected", "rejection", "why"],
    authRequired: true,
    relatedWorkflow: "application",
  }),
  entry({
    id: "faq-16",
    categoryId: "cat-application",
    sortOrder: 5,
    questionEn: "Which officer or authority is currently handling my application?",
    questionOr: "ମୋ ଆବେଦନ ବର୍ତ୍ତମାନ କେଉଁ ଅଧିକାରୀ ଦେଖୁଛନ୍ତି?",
    listTitleEn: "Handling officer",
    listTitleOr: "ଦାୟିତ୍ୱରତ ଅଧିକାରୀ",
    aliases: ["who handles my application", "assigned officer application"],
    keywords: ["officer", "authority", "handling", "application"],
    authRequired: true,
    relatedWorkflow: "application",
  }),
  entry({
    id: "faq-17",
    categoryId: "cat-application",
    sortOrder: 6,
    questionEn: "What should I do if my approved benefit has not been received?",
    questionOr: "ଅନୁମୋଦିତ ଲାଭ ନ ମିଳିଲେ କଣ କରିବି?",
    listTitleEn: "Benefit not received",
    listTitleOr: "ଲାଭ ମିଳିନାହିଁ",
    aliases: ["benefit not received", "approved but no benefit"],
    keywords: ["benefit", "not received", "approved"],
    authRequired: false,
    relatedWorkflow: "benefit",
  }),
  entry({
    id: "faq-18",
    categoryId: "cat-grievance",
    sortOrder: 1,
    questionEn: "How can I register a public grievance through WhatsApp?",
    questionOr: "WhatsApp ରେ ସାର୍ବଜନୀନ ଅଭିଯୋଗ କିପରି ଦାଖଲ କରିବି?",
    listTitleEn: "Register a grievance",
    listTitleOr: "ଅଭିଯୋଗ ଦାଖଲ",
    aliases: ["file complaint", "register grievance", "submit complaint"],
    keywords: ["register", "grievance", "complaint", "whatsapp"],
    authRequired: false,
    relatedWorkflow: "grievance",
    answerEn:
      "From the main menu choose Register Grievance (after registration) or Anonymous Complaint. Follow category, location, description, optional photo, then Confirm & Submit.",
    answerOr:
      "ମୁଖ୍ୟ ମେନୁରୁ ଅଭିଯୋଗ ଦାଖଲ (ପଞ୍ଜିକରଣ ପରେ) କିମ୍ବା ଗୁପ୍ତ ଅଭିଯୋଗ ବାଛନ୍ତୁ। ବର୍ଗ, ସ୍ଥାନ, ବିବରଣୀ, ଇଚ୍ଛାନୁସାରେ ଫଟୋ, ତାପରେ ନିଶ୍ଚିତ କରି ଦାଖଲ କରନ୍ତୁ।",
  }),
  entry({
    id: "faq-19",
    categoryId: "cat-grievance",
    sortOrder: 2,
    questionEn: "Can I submit a grievance without an Application ID?",
    questionOr: "ଆବେଦନ ID ବିନା ଅଭିଯୋଗ ଦାଖଲ କରିପାରିବି କି?",
    listTitleEn: "Without Application ID",
    listTitleOr: "ଆବେଦନ ID ବିନା",
    aliases: ["grievance without application", "no application id"],
    keywords: ["without", "application id", "grievance"],
    authRequired: false,
    relatedWorkflow: "grievance",
    answerEn: "Yes. You can register a grievance in this service without an Application ID.",
    answerOr: "ହଁ। ଏହି ସେବାରେ ଆବେଦନ ID ବିନା ଅଭିଯୋଗ ଦାଖଲ କରିପାରିବେ।",
  }),
  entry({
    id: "faq-20",
    categoryId: "cat-grievance",
    sortOrder: 3,
    questionEn: "Can I upload photographs or videos as evidence?",
    questionOr: "ପ୍ରମାଣ ଭାବେ ଫଟୋ କିମ୍ବା ଭିଡିଓ ଅପଲୋଡ୍ କରିପାରିବି କି?",
    listTitleEn: "Upload evidence",
    listTitleOr: "ପ୍ରମାଣ ଅପଲୋଡ୍",
    aliases: ["attach photo", "upload evidence", "video evidence"],
    keywords: ["photo", "video", "evidence", "upload", "attach"],
    authRequired: false,
    relatedWorkflow: "grievance",
    answerEn:
      "You may attach a supported photograph during grievance registration, or skip evidence. Do not send identity document photos. Video support depends on WhatsApp and this pilot configuration.",
    answerOr:
      "ଅଭିଯୋଗ ସମୟରେ ସମର୍ଥିତ ଫଟୋ ଲଗାଇପାରିବେ କିମ୍ବା ଏଡ଼ାଇପାରିବେ। ପରିଚୟ ପତ୍ରର ଫଟୋ ପଠାନ୍ତୁ ନାହିଁ। ଭିଡିଓ WhatsApp ଓ ପାଇଲଟ୍ ସେଟିଂ ଉପରେ ନିର୍ଭର କରେ।",
  }),
  entry({
    id: "faq-21",
    categoryId: "cat-grievance",
    sortOrder: 4,
    questionEn: "How can I track my grievance?",
    questionOr: "ମୋ ଅଭିଯୋଗ କିପରି ଟ୍ରାକ୍ କରିବି?",
    listTitleEn: "Track my grievance",
    listTitleOr: "ଅଭିଯୋଗ ଟ୍ରାକ୍",
    aliases: [
      "how can i check my complaint",
      "where is my grievance",
      "complaint status",
      "my complaint update",
      "track complaint",
      "ମୋ ଅଭିଯୋଗର ସ୍ଥିତି କଣ",
      "ମୋର ଅଭିଯୋଗ ଦେଖାନ୍ତୁ",
    ],
    keywords: ["track", "grievance", "complaint", "status", "ଅଭିଯୋଗ", "ସ୍ଥିତି"],
    authRequired: false,
    relatedWorkflow: "track",
    answerEn:
      "Select Track Grievance from the main menu, or type Track Grievance. Registered citizens see their active linked complaints. Anonymous complainants use the complaint reference from the acknowledgment.",
    answerOr:
      "ମୁଖ୍ୟ ମେନୁରୁ ଅଭିଯୋଗ ଦେଖନ୍ତୁ ବାଛନ୍ତୁ, କିମ୍ବା Track Grievance ଲେଖନ୍ତୁ। ପଞ୍ଜିକୃତ ନାଗରିକଙ୍କ ସକ୍ରିୟ ଅଭିଯୋଗ ତାଲିକା ଦେଖାଯିବ। ଗୁପ୍ତ ଅଭିଯୋଗରେ ସ୍ୱୀକୃତିରେ ଥିବା ସନ୍ଦର୍ଭ ବ୍ୟବହାର କରନ୍ତୁ।",
  }),
  entry({
    id: "faq-22",
    categoryId: "cat-grievance",
    sortOrder: 5,
    questionEn: "How long will it take to resolve my grievance?",
    questionOr: "ମୋ ଅଭିଯୋଗ ସମାଧାନରେ କେତେ ସମୟ ଲାଗିବ?",
    listTitleEn: "Resolution time",
    listTitleOr: "ସମାଧାନ ସମୟ",
    aliases: ["how long to resolve", "resolution timeline"],
    keywords: ["how long", "resolve", "timeline", "days"],
    authRequired: false,
    relatedWorkflow: "track",
  }),
  entry({
    id: "faq-23",
    categoryId: "cat-grievance",
    sortOrder: 6,
    questionEn: "What should I do if my grievance is marked resolved but the issue continues?",
    questionOr: "ଅଭିଯୋଗ ସମାଧାନ ବୋଲି ଚିହ୍ନିତ ହେଲେ ମଧ୍ୟ ସମସ୍ୟା ରହିଲେ କଣ କରିବି?",
    listTitleEn: "Still not resolved",
    listTitleOr: "ଏପର୍ଯ୍ୟନ୍ତ ସମାଧାନ ନୁହେଁ",
    aliases: ["resolved but problem continues", "not satisfied with resolution", "reopen grievance"],
    keywords: ["resolved", "continues", "reopen", "not satisfied"],
    authRequired: false,
    relatedWorkflow: "help",
    answerEn:
      "Use Track Grievance to review the official status and remarks. To ask the office team for further help, open Help and choose Help desk. This chatbot does not automatically reopen official records.",
    answerOr:
      "ସରକାରୀ ସ୍ଥିତି ଓ ମନ୍ତବ୍ୟ ପାଇଁ ଅଭିଯୋଗ ଦେଖନ୍ତୁ ବ୍ୟବହାର କରନ୍ତୁ। ଅଫିସ୍ ଦଳକୁ ସହାୟତା ପାଇଁ Help ଖୋଲି Help desk ବାଛନ୍ତୁ। ଏହି ଚାଟବଟ୍ ନିଜେ ସରକାରୀ ରେକର୍ଡ ପୁନଃଖୋଲେ ନାହିଁ।",
  }),
  entry({
    id: "faq-24",
    categoryId: "cat-grievance",
    sortOrder: 7,
    questionEn: "How can I escalate an unresolved grievance?",
    questionOr: "ଅସମାହିତ ଅଭିଯୋଗ କିପରି ଉଚ୍ଚତର ସ୍ତରକୁ ନେଇପାରିବି?",
    listTitleEn: "Escalate grievance",
    listTitleOr: "ଅଭିଯୋଗ ଏସ୍କାଲେଟ୍",
    aliases: ["escalate complaint", "escalate unresolved"],
    keywords: ["escalate", "unresolved", "escalation"],
    authRequired: false,
    relatedWorkflow: "help",
    answerEn:
      "Open Help and choose Help desk to record a request for the office team. Official escalation or reopening is handled by authorised staff, not by an automatic chatbot status change.",
    answerOr:
      "Help ଖୋଲି Help desk ବାଛି ଅଫିସ୍ ଦଳ ପାଇଁ ଅନୁରୋଧ ରେକର୍ଡ କରନ୍ତୁ। ଆଧିକାରିକ ଏସ୍କାଲେସନ୍ କିମ୍ବା ପୁନଃଖୋଲିବା କର୍ମଚାରୀଙ୍କ ଦ୍ୱାରା ହୁଏ; ଚାଟବଟ୍ ସ୍ୱୟଂ ସ୍ଥିତି ବଦଳାଏ ନାହିଁ।",
  }),
  entry({
    id: "faq-25",
    categoryId: "cat-panchayat",
    sortOrder: 1,
    questionEn: "Who is the concerned authority for my Gram Panchayat?",
    questionOr: "ମୋ ଗ୍ରାମ ପଞ୍ଚାୟତର ଦାୟିତ୍ୱରତ କର୍ତ୍ତୃପକ୍ଷ କିଏ?",
    listTitleEn: "GP authority",
    listTitleOr: "ଜିପି କର୍ତ୍ତୃପକ୍ଷ",
    aliases: ["gram panchayat officer", "who is my sarpanch contact"],
    keywords: ["authority", "gram panchayat", "concerned"],
    authRequired: false,
    relatedWorkflow: "help",
  }),
  entry({
    id: "faq-26",
    categoryId: "cat-panchayat",
    sortOrder: 2,
    questionEn: "How can I find my Block or Gram Panchayat office details?",
    questionOr: "ମୋ ବ୍ଲକ୍ କିମ୍ବା ଗ୍ରାମ ପଞ୍ଚାୟତ କାର୍ଯ୍ୟାଳୟ ବିବରଣୀ କିପରି ପାଇବି?",
    listTitleEn: "Office details",
    listTitleOr: "କାର୍ଯ୍ୟାଳୟ ବିବରଣୀ",
    aliases: ["block office", "panchayat office address"],
    keywords: ["block", "office", "gram panchayat", "details"],
    authRequired: false,
    relatedWorkflow: "help",
  }),
  entry({
    id: "faq-27",
    categoryId: "cat-panchayat",
    sortOrder: 3,
    questionEn: "Where can I report an issue related to a public facility?",
    questionOr: "ସାର୍ବଜନୀନ ସୁବିଧା ସମ୍ପର୍କିତ ସମସ୍ୟା କେଉଁଠି ରିପୋର୍ଟ କରିବି?",
    listTitleEn: "Report public facility",
    listTitleOr: "ସାର୍ବଜନୀନ ସୁବିଧା",
    aliases: ["public facility issue", "report facility problem"],
    keywords: ["public", "facility", "report", "issue"],
    authRequired: false,
    relatedWorkflow: "grievance",
    answerEn:
      "Use Register Grievance or Anonymous Complaint and choose the location where the problem is. That location is the problem site, not necessarily your home address.",
    answerOr:
      "ଅଭିଯୋଗ ଦାଖଲ କିମ୍ବା ଗୁପ୍ତ ଅଭିଯୋଗ ବ୍ୟବହାର କରି ସମସ୍ୟା ଥିବା ସ୍ଥାନ ବାଛନ୍ତୁ। ସେହି ସ୍ଥାନ ସମସ୍ୟାର ସ୍ଥାନ; ଆବଶ୍ୟକ ନୁହେଁ ଯେ ସେହି ଆପଣଙ୍କ ଘର।",
  }),
  entry({
    id: "faq-28",
    categoryId: "cat-panchayat",
    sortOrder: 4,
    questionEn: "How can I report a problem with a village-level service or infrastructure?",
    questionOr: "ଗାଁ ସ୍ତରୀୟ ସେବା କିମ୍ବା ଭିତ୍ତିଭୂମି ସମସ୍ୟା କିପରି ରିପୋର୍ଟ କରିବି?",
    listTitleEn: "Village infrastructure",
    listTitleOr: "ଗାଁ ଭିତ୍ତିଭୂମି",
    aliases: ["village road", "handpump", "village service problem"],
    keywords: ["village", "infrastructure", "service", "road", "water"],
    authRequired: false,
    relatedWorkflow: "grievance",
    answerEn:
      "Register a grievance, select the matching category (for example drinking water or rural infrastructure), and choose the village where the problem is located.",
    answerOr:
      "ଅଭିଯୋଗ ଦାଖଲ କରନ୍ତୁ, ଉପଯୁକ୍ତ ବର୍ଗ (ଯେପରି ପାନୀୟ ଜଳ କିମ୍ବା ଗ୍ରାମୀଣ ଭିତ୍ତିଭୂମି) ବାଛନ୍ତୁ ଓ ସମସ୍ୟା ଥିବା ଗାଁ ବାଛନ୍ତୁ।",
  }),
  entry({
    id: "faq-29",
    categoryId: "cat-chatbot",
    sortOrder: 1,
    questionEn: "Is the WhatsApp chatbot available in Odia?",
    questionOr: "WhatsApp ଚାଟବଟ୍ ଓଡ଼ିଆରେ ଉପଲବ୍ଧ କି?",
    listTitleEn: "Odia language",
    listTitleOr: "ଓଡ଼ିଆ ଭାଷା",
    aliases: ["odia support", "language odia", "ଓଡ଼ିଆ"],
    keywords: ["odia", "language", "ଓଡ଼ିଆ"],
    authRequired: false,
    relatedWorkflow: "language",
    answerEn: "Yes. Choose Odia at the start, or use Change Language from the main menu later.",
    answerOr: "ହଁ। ଆରମ୍ଭରେ ଓଡ଼ିଆ ବାଛନ୍ତୁ, କିମ୍ବା ପରେ ମୁଖ୍ୟ ମେନୁରୁ ଭାଷା ବଦଳାନ୍ତୁ ବ୍ୟବହାର କରନ୍ତୁ।",
  }),
  entry({
    id: "faq-30",
    categoryId: "cat-chatbot",
    sortOrder: 2,
    questionEn: "What should I do if the chatbot does not recognize my Unique ID?",
    questionOr: "ଚାଟବଟ୍ Unique ID ଚିହ୍ନି ନ ପାରିଲେ କଣ କରିବି?",
    listTitleEn: "ID not recognized",
    listTitleOr: "ID ଚିହ୍ନିବା ନାହିଁ",
    aliases: ["id not accepted", "wrong citizen id"],
    keywords: ["unique id", "not recognize", "invalid id"],
    authRequired: false,
    relatedWorkflow: "register",
  }),
  entry({
    id: "faq-31",
    categoryId: "cat-chatbot",
    sortOrder: 3,
    questionEn: "Why is the chatbot not accepting my response?",
    questionOr: "ଚାଟବଟ୍ ମୋ ଉତ୍ତର କାହିଁକି ଗ୍ରହଣ କରୁନାହିଁ?",
    listTitleEn: "Response not accepted",
    listTitleOr: "ଉତ୍ତର ଗ୍ରହଣ ନୁହେଁ",
    aliases: ["invalid reply", "button not working", "not accepting"],
    keywords: ["not accepting", "invalid", "response", "button"],
    authRequired: false,
    relatedWorkflow: "help",
    answerEn:
      "Use the latest message buttons or list. Old buttons may no longer be active. For free text, follow the length and format asked. Send Hi to restart if needed.",
    answerOr:
      "ସର୍ବଶେଷ ବାର୍ତ୍ତାର ବଟନ୍ କିମ୍ବା ତାଲିକା ବ୍ୟବହାର କରନ୍ତୁ। ପୁରୁଣା ବଟନ୍ ଅଚଳ ହୋଇପାରେ। ଲେଖା ପାଇଁ କୁହାଯାଇଥିବା ଫର୍ମାଟ୍ ମାନନ୍ତୁ। ଦରକାର ହେଲେ Hi ପଠାନ୍ତୁ।",
  }),
  entry({
    id: "faq-32",
    categoryId: "cat-chatbot",
    sortOrder: 4,
    questionEn: "Can I restart the chatbot conversation?",
    questionOr: "ଚାଟବଟ୍ ବାର୍ତ୍ତାଳାପ ପୁନରାରମ୍ଭ କରିପାରିବି କି?",
    listTitleEn: "Restart conversation",
    listTitleOr: "ପୁନରାରମ୍ଭ",
    aliases: ["restart chat", "start over", "send hi again"],
    keywords: ["restart", "hi", "start", "again"],
    authRequired: false,
    relatedWorkflow: null,
    answerEn:
      "Yes. Send Hi to begin again. Exit ends the current conversation but keeps your registration. Submitted grievances are not deleted by restarting.",
    answerOr:
      "ହଁ। ପୁଣି ଆରମ୍ଭ କରିବାକୁ Hi ପଠାନ୍ତୁ। Exit ବର୍ତ୍ତମାନ ବାର୍ତ୍ତାଳାପ ବନ୍ଦ କରେ କିନ୍ତୁ ପଞ୍ଜିକରଣ ରଖେ। ଦାଖଲ ହୋଇଥିବା ଅଭିଯୋଗ ଡିଲିଟ୍ ହୁଏ ନାହିଁ।",
  }),
  entry({
    id: "faq-33",
    categoryId: "cat-chatbot",
    sortOrder: 5,
    questionEn: "How can I speak to a departmental official?",
    questionOr: "ବିଭାଗୀୟ ଅଧିକାରୀଙ୍କ ସହ କିପରି କଥା ହେବି?",
    listTitleEn: "Speak to official",
    listTitleOr: "ଅଧିକାରୀଙ୍କ ସହ",
    aliases: ["talk to officer", "human support", "call office"],
    keywords: ["official", "officer", "human", "speak", "help desk"],
    authRequired: false,
    relatedWorkflow: "help",
    answerEn:
      "This chatbot is an automated assistance service. Use Help and Help desk to record a request for the office team. It does not place a live call to a government officer.",
    answerOr:
      "ଏହି ଚାଟବଟ୍ ଏକ ସ୍ୱୟଂଚାଳିତ ସହାୟତା ସେବା। Help ଓ Help desk ବ୍ୟବହାର କରି ଅଫିସ୍ ଦଳ ପାଇଁ ଅନୁରୋଧ ରେକର୍ଡ କରନ୍ତୁ। ଏହା ସରକାରୀ ଅଧିକାରୀଙ୍କୁ ସିଧା କଲ୍ କରେ ନାହିଁ।",
  }),
];

if (faqEntries.length !== 33) {
  throw new Error(`Expected 33 FAQ entries, found ${faqEntries.length}`);
}
