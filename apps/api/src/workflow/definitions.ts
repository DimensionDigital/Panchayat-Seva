import type { WorkflowDefinition, WorkflowNode } from "./types";

const button = (id: string, labelKey: string) => ({ id, labelKey });
const row = (id: string, titleKey: string, descriptionKey: string, sectionKey: string) => ({
  id,
  titleKey,
  descriptionKey,
  sectionKey,
});

function workflow(key: string, entryNodeId: string, nodes: WorkflowNode[]): WorkflowDefinition {
  return {
    key,
    version: 1,
    entryNodeId,
    nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
  };
}

const onboarding = workflow("onboarding", "lang", [
  {
    id: "lang",
    type: "buttons",
    messageKey: "welcome.new",
    submitAction: "session.setLanguage",
    buttons: [button("lang.or", "language.or"), button("lang.en", "language.en")],
    transitions: { next: "notice" },
  },
  {
    id: "notice",
    type: "buttons",
    messageKey: "notice.body",
    submitAction: "consent.answer",
    buttons: [button("agree", "buttons.agree"), button("decline", "buttons.decline")],
    transitions: { agree: "@access", decline: "declined" },
  },
  { id: "declined", type: "exit", messageKey: "notice.declined", transitions: {} },
]);

const register = workflow("register", "go", [
  {
    id: "go",
    type: "branch",
    auto: true,
    autoAction: "auth.toAuth",
    transitions: { next: "@auth" },
  },
]);

const access = workflow("access", "choose", [
  {
    id: "choose",
    type: "buttons",
    messageKey: "access.prompt",
    buttons: [
      button("register", "access.register_title"),
      button("anonymous", "menu.anonymous_title"),
      button("track", "menu.track_title"),
    ],
    transitions: {
      register: "@auth",
      anonymous: "@anonymous_grievance",
      track: "@track",
    },
  },
]);

const resume = workflow("resume", "welcome", [
  {
    id: "welcome",
    type: "buttons",
    messageKey: "welcome.returning",
    buttons: [button("continue", "buttons.continue"), button("change_language", "buttons.language")],
    transitions: { continue: "@menu", change_language: "pick_lang" },
  },
  {
    id: "pick_lang",
    type: "buttons",
    messageKey: "language.prompt",
    submitAction: "session.setLanguage",
    buttons: [button("lang.or", "language.or"), button("lang.en", "language.en")],
    transitions: { next: "@menu" },
  },
]);

const menu = workflow("menu", "main", [
  {
    id: "main",
    type: "main_menu",
    messageKey: "menu.prompt",
    listButtonKey: "menu.open",
    rows: [
      row("eligibility", "menu.eligibility_title", "menu.eligibility_desc", "menu.section_services"),
      row("application", "menu.application_title", "menu.application_desc", "menu.section_services"),
      row("benefit", "menu.benefit_title", "menu.benefit_desc", "menu.section_services"),
      row("grievance", "menu.grievance_title", "menu.grievance_desc", "menu.section_services"),
      row("track", "menu.track_title", "menu.track_desc", "menu.section_services"),
      row("anonymous_grievance", "menu.anonymous_title", "menu.anonymous_desc", "menu.section_services"),
      row("more", "menu.more_title", "menu.more_desc", "menu.section_more"),
    ],
    transitions: {
      eligibility: "@eligibility",
      application: "@application",
      benefit: "@benefit",
      grievance: "@grievance",
      track: "@track",
      anonymous_grievance: "@anonymous_grievance",
      more: "@more",
    },
  },
]);

const more = workflow("more", "choose", [
  {
    id: "choose",
    type: "list",
    messageKey: "menu.more_prompt",
    listButtonKey: "menu.open",
    rows: [
      row("faq", "menu.faq_title", "menu.faq_desc", "menu.section_more"),
      row("switch_applicant", "menu.switch_title", "menu.switch_desc", "menu.section_more"),
      row("add_profile", "menu.add_profile_title", "menu.add_profile_desc", "menu.section_more"),
      row("language", "menu.language_title", "menu.language_desc", "menu.section_more"),
      row("help", "menu.help_title", "menu.help_desc", "menu.section_more"),
      row("exit", "menu.exit_title", "menu.exit_desc", "menu.section_more"),
      row("menu", "buttons.menu", "menu.more_back_desc", "menu.section_more"),
    ],
    transitions: {
      faq: "@faq",
      switch_applicant: "@switch_applicant",
      add_profile: "@add_profile",
      language: "@language",
      help: "@help",
      exit: "goodbye",
      menu: "@menu",
    },
  },
  { id: "goodbye", type: "exit", messageKey: "exit.body", transitions: {} },
]);

const auth = workflow("auth", "ask_id", [
  {
    id: "ask_id",
    type: "text_input",
    messageKey: "auth.id_prompt",
    input: {
      field: "citizenCode",
      pattern: "^DEMO-\\d{4}$",
      errorKey: "auth.id_bad",
      rejectSensitiveIdentifiers: true,
      uppercase: true,
    },
    transitions: { next: "resolve" },
  },
  {
    id: "resolve",
    type: "lookup",
    auto: true,
    autoAction: "auth.resolveCitizen",
    transitions: { found: "challenge", missing: "unknown", unavailable: "unavailable" },
  },
  {
    id: "challenge",
    type: "branch",
    auto: true,
    autoAction: "auth.beginChallenge",
    transitions: { ok: "ask_otp", error: "provider_down" },
  },
  {
    id: "ask_otp",
    type: "text_input",
    messageKey: "auth.otp_prompt_pilot",
    input: {
      field: "otpCode",
      pattern: "^\\d{4,8}$",
      errorKey: "auth.otp_bad_format",
      rejectSensitiveIdentifiers: true,
    },
    transitions: { next: "verify" },
  },
  {
    id: "verify",
    type: "lookup",
    auto: true,
    autoAction: "auth.verifyOtp",
    transitions: {
      ok: "profile",
      invalid: "otp_invalid",
      expired: "otp_expired",
      locked: "locked",
      missing: "ask_id",
    },
  },
  {
    id: "profile",
    type: "confirmation",
    messageKey: "auth.profile_confirm",
    buttons: [button("confirm", "buttons.confirm"), button("cancel", "buttons.cancel")],
    transitions: { confirm: "resume", cancel: "cancel_verify" },
  },
  {
    id: "cancel_verify",
    type: "branch",
    auto: true,
    autoAction: "auth.cancelVerify",
    transitions: { next: "@access" },
  },
  {
    id: "otp_invalid",
    type: "buttons",
    messageKey: "auth.otp_invalid",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "ask_otp", menu: "route_menu" },
  },
  {
    id: "otp_expired",
    type: "buttons",
    messageKey: "auth.otp_expired",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "ask_id", menu: "route_menu" },
  },
  {
    id: "resume",
    type: "branch",
    auto: true,
    autoAction: "auth.resumeTarget",
    transitions: { menu: "@menu", service: "jump_service" },
  },
  {
    id: "jump_service",
    type: "branch",
    auto: true,
    autoAction: "auth.jumpResume",
    transitions: {
      grievance: "@grievance",
      track: "@track",
      application: "@application",
      benefit: "@benefit",
      eligibility: "@eligibility",
      register: "@menu",
      menu: "@menu",
    },
  },
  {
    id: "unknown",
    type: "buttons",
    messageKey: "auth.id_unknown",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "ask_id", menu: "route_menu" },
  },
  {
    id: "unavailable",
    type: "buttons",
    messageKey: "auth.unavailable",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "route_menu" },
  },
  {
    id: "provider_down",
    type: "buttons",
    messageKey: "auth.provider_down",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "route_menu" },
  },
  {
    id: "locked",
    type: "buttons",
    messageKey: "auth.otp_locked",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "route_menu" },
  },
  {
    id: "route_menu",
    type: "branch",
    auto: true,
    autoAction: "session.routeMenu",
    transitions: { registered: "@menu", guest: "@access" },
  },
]);

const switchApplicant = workflow("switch_applicant", "confirm", [
  {
    id: "confirm",
    type: "buttons",
    messageKey: "auth.switch_confirm",
    submitAction: "auth.switchChoice",
    buttons: [button("switch_yes", "buttons.switch_yes"), button("switch_cancel", "buttons.cancel")],
    transitions: { switch: "clear", cancel: "@menu" },
  },
  {
    id: "clear",
    type: "branch",
    auto: true,
    autoAction: "auth.beginSwitch",
    transitions: { next: "@auth" },
  },
]);

const addProfile = workflow("add_profile", "go", [
  {
    id: "go",
    type: "branch",
    auto: true,
    autoAction: "auth.beginAddProfile",
    transitions: { next: "@auth" },
  },
]);

const language = workflow("language", "pick", [
  {
    id: "pick",
    type: "buttons",
    messageKey: "language.prompt",
    submitAction: "session.setLanguage",
    buttons: [button("lang.or", "language.or"), button("lang.en", "language.en")],
    transitions: { next: "@menu" },
  },
]);

const help = workflow("help", "help", [
  {
    id: "help",
    type: "buttons",
    messageKey: "help.body",
    renderAction: "support.present",
    submitAction: "support.choice",
    transitions: {
      menu: "@menu",
      language: "@language",
      escalate: "escalate",
      opt_out: "opt_out",
      opt_in: "opt_in",
    },
  },
  {
    id: "escalate",
    type: "branch",
    auto: true,
    autoAction: "support.create",
    transitions: { ok: "escalated", error: "help" },
  },
  {
    id: "escalated",
    type: "result",
    messageKey: "help.escalated",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
  {
    id: "opt_out",
    type: "result",
    messageKey: "help.opted_out",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
  {
    id: "opt_in",
    type: "result",
    messageKey: "help.opted_in",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
]);

const eligibility = workflow("eligibility", "pick", [
  {
    id: "pick",
    type: "list",
    messageKey: "eligibility.prompt",
    listButtonKey: "menu.open",
    renderAction: "schemes.list",
    submitAction: "schemes.select",
    navigation: true,
    transitions: { next: "ask", empty: "empty" },
  },
  {
    id: "empty",
    type: "result",
    messageKey: "eligibility.empty",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
  {
    id: "ask",
    type: "buttons",
    renderAction: "schemes.presentQuestion",
    submitAction: "schemes.answer",
    transitions: { more: "ask", done: "evaluate" },
  },
  {
    id: "evaluate",
    type: "branch",
    auto: true,
    autoAction: "schemes.evaluate",
    transitions: {
      eligible: "result_eligible",
      not_satisfied: "result_not_satisfied",
      insufficient: "result_insufficient",
      error: "empty",
    },
  },
  {
    id: "result_eligible",
    type: "result",
    buttons: [button("another", "buttons.another"), button("menu", "buttons.menu")],
    transitions: { another: "pick", menu: "@menu" },
  },
  {
    id: "result_not_satisfied",
    type: "result",
    buttons: [button("another", "buttons.another"), button("menu", "buttons.menu")],
    transitions: { another: "pick", menu: "@menu" },
  },
  {
    id: "result_insufficient",
    type: "result",
    buttons: [button("another", "buttons.another"), button("menu", "buttons.menu")],
    transitions: { another: "pick", menu: "@menu" },
  },
]);

const application = workflow("application", "pick", [
  {
    id: "pick",
    type: "list",
    messageKey: "application.prompt",
    listButtonKey: "menu.open",
    renderAction: "applications.list",
    submitAction: "applications.select",
    navigation: true,
    transitions: { selected: "lookup", enter: "enter_id", empty: "empty" },
  },
  {
    id: "enter_id",
    type: "text_input",
    messageKey: "application.enter_prompt",
    input: {
      field: "applicationRef",
      pattern: "^APP-[A-Z0-9-]{4,40}$",
      errorKey: "application.bad_format",
      rejectSensitiveIdentifiers: true,
      uppercase: true,
    },
    transitions: { next: "lookup" },
  },
  {
    id: "lookup",
    type: "lookup",
    auto: true,
    autoAction: "applications.lookup",
    transitions: { found: "result", missing: "missing", error: "missing" },
  },
  {
    id: "result",
    type: "result",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
  {
    id: "missing",
    type: "buttons",
    messageKey: "application.missing",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "pick", menu: "@menu" },
  },
  {
    id: "empty",
    type: "result",
    messageKey: "application.empty",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
]);

const benefit = workflow("benefit", "pick", [
  {
    id: "pick",
    type: "list",
    messageKey: "benefit.prompt",
    listButtonKey: "menu.open",
    renderAction: "benefits.list",
    submitAction: "benefits.select",
    navigation: true,
    transitions: { next: "verify" },
  },
  {
    id: "verify",
    type: "lookup",
    auto: true,
    autoAction: "benefits.verify",
    transitions: {
      received: "result_received",
      no_record: "result_none",
      unavailable: "result_unavailable",
      error: "result_unavailable",
    },
  },
  {
    id: "result_received",
    type: "result",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
  {
    id: "result_none",
    type: "result",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
  {
    id: "result_unavailable",
    type: "result",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
]);

const grievance = workflow("grievance", "category", [
  {
    id: "collect_mode",
    type: "buttons",
    messageKey: "grievance.collect_mode_prompt",
    submitAction: "grievance.chooseCollectMode",
    buttons: [
      button("template", "buttons.complaint_template"),
      button("guided", "buttons.complaint_guided"),
      button("exit", "buttons.exit"),
    ],
    transitions: {
      template: "template_prompt",
      guided: "category",
      district: "district",
      exit: "exit_confirm",
    },
  },
  {
    id: "template_prompt",
    type: "text_input",
    messageKey: "grievance.template_prompt",
    input: {
      field: "complaintTemplate",
      minLength: 20,
      maxLength: 2000,
      errorKey: "grievance.template_invalid",
      rejectSensitiveIdentifiers: true,
    },
    transitions: { next: "template_parse" },
  },
  {
    id: "template_parse",
    type: "lookup",
    auto: true,
    autoAction: "grievance.parseTemplate",
    transitions: { ok: "attach", fix: "template_fix_route", guided: "category" },
  },
  {
    id: "template_fix_route",
    type: "branch",
    auto: true,
    autoAction: "grievance.templateFixRoute",
    transitions: { text: "template_fix", choice: "template_fix_choice" },
  },
  {
    id: "template_fix",
    type: "text_input",
    messageKey: "grievance.template_fix_prompt",
    renderAction: "grievance.templateFixPrompt",
    input: {
      field: "templateFix",
      minLength: 1,
      maxLength: 800,
      errorKey: "grievance.template_fix_invalid",
      rejectSensitiveIdentifiers: true,
    },
    transitions: { next: "template_apply_fix" },
  },
  {
    id: "template_fix_choice",
    type: "list",
    messageKey: "grievance.template_fix_prompt",
    renderAction: "grievance.templateFixPrompt",
    listButtonKey: "grievance.template_fix_choose",
    submitAction: "grievance.setTemplateFixChoice",
    transitions: { next: "template_apply_fix" },
  },
  {
    id: "template_apply_fix",
    type: "lookup",
    auto: true,
    autoAction: "grievance.applyTemplateFix",
    transitions: { ok: "attach", fix: "template_fix_route", guided: "category" },
  },
  {
    id: "category",
    type: "list",
    messageKey: "grievance.category_prompt",
    listButtonKey: "menu.open",
    navigation: true,
    submitAction: "grievance.setCategory",
    rows: [
      row("cat.drinking_water", "grievance.cat_water", "grievance.cat_water_desc", "grievance.section"),
      row("cat.rural_infrastructure", "grievance.cat_infra", "grievance.cat_infra_desc", "grievance.section"),
      row("cat.scheme_complaint", "grievance.cat_scheme", "grievance.cat_scheme_desc", "grievance.section"),
      row("cat.sanitation", "grievance.cat_sanitation", "grievance.cat_sanitation_desc", "grievance.section"),
      row("cat.other", "grievance.cat_other", "grievance.cat_other_desc", "grievance.section"),
    ],
    transitions: { next: "address_gate", review: "review" },
  },
  {
    id: "address_gate",
    type: "branch",
    auto: true,
    autoAction: "grievance.addressGate",
    transitions: { offer: "address_offer", manual: "district" },
  },
  {
    id: "address_offer",
    type: "buttons",
    renderAction: "grievance.addressPrompt",
    submitAction: "grievance.chooseAddress",
    buttons: [
      button("use_address", "buttons.use_address"),
      button("another_location", "buttons.another_location"),
      button("exit", "buttons.exit"),
    ],
    transitions: {
      complete: "describe",
      need_village: "village",
      need_gp: "gp",
      need_block: "block",
      another: "collect_mode",
    },
  },
  {
    id: "district",
    type: "list",
    messageKey: "grievance.district_prompt",
    listButtonKey: "menu.open",
    renderAction: "locations.districts",
    submitAction: "grievance.setDistrict",
    navigation: true,
    transitions: { next: "block", review: "review" },
  },
  {
    id: "block",
    type: "list",
    messageKey: "grievance.block_prompt",
    listButtonKey: "menu.open",
    renderAction: "locations.blocks",
    submitAction: "grievance.setBlock",
    navigation: true,
    transitions: { next: "gp", review: "review" },
  },
  {
    id: "gp",
    type: "list",
    messageKey: "grievance.gp_prompt",
    listButtonKey: "menu.open",
    renderAction: "locations.gps",
    submitAction: "grievance.setGp",
    navigation: true,
    transitions: { next: "village", describe: "describe", review: "review" },
  },
  {
    id: "village",
    type: "list",
    messageKey: "grievance.village_prompt",
    listButtonKey: "menu.open",
    renderAction: "locations.villages",
    submitAction: "grievance.setVillage",
    navigation: true,
    transitions: { next: "describe", review: "review" },
  },
  {
    id: "describe",
    type: "text_input",
    messageKey: "grievance.describe_prompt",
    input: {
      field: "description",
      minLength: 15,
      maxLength: 800,
      errorKey: "grievance.describe_invalid",
      rejectSensitiveIdentifiers: true,
    },
    transitions: { next: "attach", review: "review" },
  },
  {
    id: "attach",
    type: "attachment",
    messageKey: "grievance.attach_prompt",
    renderAction: "grievance.attachPrompt",
    submitAction: "grievance.attach",
    buttons: [button("skip", "buttons.skip"), button("cancel", "buttons.cancel")],
    transitions: { stay: "attach", next: "review", cancel: "cancel_cleanup" },
  },
  {
    id: "review",
    type: "confirmation",
    renderAction: "grievance.summary",
    buttons: [button("confirm", "buttons.confirm_submit"), button("edit", "buttons.edit_details"), button("exit", "buttons.exit")],
    transitions: { confirm: "duplicate_gate", edit: "edit" },
  },
  {
    id: "duplicate_gate",
    type: "branch",
    auto: true,
    autoAction: "grievance.duplicateCheck",
    transitions: { none: "persist", found: "duplicate_offer" },
  },
  {
    id: "duplicate_offer",
    type: "result",
    submitAction: "grievance.duplicateChoice",
    buttons: [
      button("view_existing", "buttons.view_existing"),
      button("continue_new", "buttons.continue_new"),
      button("cancel", "buttons.cancel"),
    ],
    transitions: { view: "show_similar", continue: "persist", cancel: "cancel_cleanup" },
  },
  {
    id: "show_similar",
    type: "lookup",
    auto: true,
    autoAction: "grievance.track",
    transitions: { found: "similar_result", missing: "review", error: "review" },
  },
  {
    id: "similar_result",
    type: "result",
    buttons: [button("menu", "buttons.menu"), button("continue", "buttons.continue")],
    transitions: { menu: "@menu", continue: "review" },
  },
  {
    id: "edit",
    type: "list",
    messageKey: "grievance.edit_prompt",
    listButtonKey: "menu.open",
    submitAction: "grievance.beginEdit",
    rows: [
      row("edit.category", "grievance.edit_category", "grievance.edit_category_desc", "grievance.section"),
      row("edit.district", "grievance.edit_district", "grievance.edit_district_desc", "grievance.section"),
      row("edit.block", "grievance.edit_block", "grievance.edit_block_desc", "grievance.section"),
      row("edit.gp", "grievance.edit_gp", "grievance.edit_gp_desc", "grievance.section"),
      row("edit.village", "grievance.edit_village", "grievance.edit_village_desc", "grievance.section"),
      row("edit.description", "grievance.edit_description", "grievance.edit_description_desc", "grievance.section"),
      row("edit.attachment", "grievance.edit_attachment", "grievance.edit_attachment_desc", "grievance.section"),
      row("edit.review", "grievance.edit_review", "grievance.edit_review_desc", "grievance.section"),
      row("exit", "menu.exit_title", "menu.exit_desc", "grievance.section"),
    ],
    transitions: {
      "edit.category": "category",
      "edit.district": "district",
      "edit.block": "block",
      "edit.gp": "gp",
      "edit.village": "village",
      "edit.description": "describe",
      "edit.attachment": "attach",
      "edit.review": "review",
    },
  },
  {
    id: "persist",
    type: "persist",
    auto: true,
    autoAction: "grievance.persist",
    transitions: { ok: "done", error: "failed" },
  },
  {
    id: "done",
    type: "result",
    messageKey: "grievance.saved",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "@menu" },
  },
  {
    id: "failed",
    type: "result",
    messageKey: "grievance.failed",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "review", menu: "@menu" },
  },
  {
    id: "exit_confirm",
    type: "buttons",
    messageKey: "grievance.exit_confirm",
    submitAction: "grievance.exitChoice",
    buttons: [button("yes_exit", "buttons.yes_exit"), button("continue_complaint", "buttons.continue_complaint")],
    transitions: { discard: "cancel_cleanup" },
  },
  {
    id: "cancel_cleanup",
    type: "branch",
    auto: true,
    autoAction: "grievance.cancel",
    transitions: { ok: "cancelled" },
  },
  { id: "cancelled", type: "exit", messageKey: "exit.body", transitions: {} },
]);

const anonymousGrievance = workflow("anonymous_grievance", "collect_mode", []);
anonymousGrievance.nodes = structuredClone(grievance.nodes);
anonymousGrievance.entryNodeId = "collect_mode";
anonymousGrievance.nodes.collect_mode!.messageKey = "grievance.anonymous_collect_mode";
anonymousGrievance.nodes.category!.messageKey = "grievance.anonymous_category";
anonymousGrievance.nodes.category!.transitions = { next: "district", review: "review" };
anonymousGrievance.nodes.district!.messageKey = "grievance.problem_district_prompt";
anonymousGrievance.nodes.block!.messageKey = "grievance.problem_block_prompt";
anonymousGrievance.nodes.gp!.messageKey = "grievance.problem_gp_prompt";
anonymousGrievance.nodes.village!.messageKey = "grievance.problem_village_prompt";
delete anonymousGrievance.nodes.address_gate;
delete anonymousGrievance.nodes.address_offer;
anonymousGrievance.nodes.done = {
  ...anonymousGrievance.nodes.done!,
  messageKey: "grievance.anonymous_saved",
  buttons: [button("track", "buttons.track"), button("menu", "buttons.menu")],
  transitions: { track: "@track", menu: "route_menu" },
};
anonymousGrievance.nodes.failed = {
  ...anonymousGrievance.nodes.failed!,
  transitions: { retry: "review", menu: "route_menu" },
};
anonymousGrievance.nodes.route_menu = {
  id: "route_menu",
  type: "branch",
  auto: true,
  autoAction: "session.routeMenu",
  transitions: { registered: "@menu", guest: "@access" },
};

const track = workflow("track", "start", [
  {
    id: "start",
    type: "branch",
    auto: true,
    autoAction: "track.entry",
    transitions: { registered: "load_active", guest: "enter" },
  },
  {
    id: "load_active",
    type: "branch",
    auto: true,
    autoAction: "track.loadActive",
    transitions: { list: "list", empty: "empty", error: "unavailable", guest: "enter" },
  },
  {
    id: "load_history",
    type: "branch",
    auto: true,
    autoAction: "track.loadHistory",
    transitions: { list: "list", empty_history: "empty_history", error: "unavailable", guest: "enter" },
  },
  {
    id: "list",
    type: "list",
    listButtonKey: "menu.open",
    renderAction: "track.list",
    submitAction: "track.choose",
    transitions: { list: "list", history: "load_history", enter: "enter", found: "result", missing: "stale" },
  },
  {
    id: "empty",
    type: "buttons",
    messageKey: "track.empty_active",
    buttons: [
      button("history", "buttons.history"),
      button("grievance", "buttons.register_grievance"),
      button("menu", "buttons.menu"),
    ],
    transitions: { history: "load_history", grievance: "@grievance", menu: "route_menu" },
  },
  {
    id: "empty_history",
    type: "buttons",
    messageKey: "track.empty_history",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "route_menu" },
  },
  {
    id: "unavailable",
    type: "buttons",
    messageKey: "track.unavailable",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "start", menu: "route_menu" },
  },
  {
    id: "stale",
    type: "buttons",
    messageKey: "track.stale",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "start", menu: "route_menu" },
  },
  {
    id: "enter",
    type: "text_input",
    messageKey: "track.prompt",
    input: {
      field: "trackRef",
      pattern: "^GRV-[A-Z0-9-]{4,40}$",
      errorKey: "track.bad_format",
      rejectSensitiveIdentifiers: true,
      uppercase: true,
    },
    transitions: { next: "lookup" },
  },
  {
    id: "lookup",
    type: "lookup",
    auto: true,
    autoAction: "grievance.track",
    transitions: { found: "result", missing: "missing", error: "missing" },
  },
  {
    id: "result",
    type: "result",
    buttons: [button("menu", "buttons.menu")],
    transitions: { menu: "route_menu" },
  },
  {
    id: "missing",
    type: "buttons",
    messageKey: "track.missing",
    buttons: [button("retry", "buttons.retry"), button("menu", "buttons.menu")],
    transitions: { retry: "enter", menu: "route_menu" },
  },
  {
    id: "route_menu",
    type: "branch",
    auto: true,
    autoAction: "session.routeMenu",
    transitions: { registered: "@menu", guest: "@access" },
  },
]);

const faq = workflow("faq", "categories", [
  {
    id: "categories",
    type: "list",
    listButtonKey: "menu.open",
    renderAction: "faq.categories",
    submitAction: "faq.chooseCategory",
    transitions: { questions: "questions", ask: "ask" },
  },
  {
    id: "questions",
    type: "list",
    listButtonKey: "menu.open",
    renderAction: "faq.questions",
    submitAction: "faq.chooseEntry",
    transitions: { answer: "answer", auth: "need_auth" },
  },
  {
    id: "ask",
    type: "text_input",
    messageKey: "faq.ask_prompt",
    input: {
      field: "faqQuery",
      minLength: 4,
      maxLength: 200,
      errorKey: "faq.ask_invalid",
      rejectSensitiveIdentifiers: true,
    },
    transitions: { next: "match" },
  },
  {
    id: "match",
    type: "lookup",
    auto: true,
    autoAction: "faq.matchText",
    transitions: { answer: "answer", miss: "miss", auth: "need_auth", track: "@track" },
  },
  {
    id: "answer",
    type: "result",
    submitAction: "faq.next",
    buttons: [
      button("open_related", "buttons.open_related"),
      button("faq_back", "buttons.faq_back"),
      button("menu", "buttons.menu"),
    ],
    transitions: {
      back: "categories",
      menu: "route_menu",
      track: "@track",
      grievance: "@grievance",
      application: "@application",
      eligibility: "@eligibility",
      help: "@help",
      register: "@register",
      benefit: "@benefit",
      language: "@language",
    },
  },
  {
    id: "miss",
    type: "buttons",
    messageKey: "faq.no_match",
    buttons: [button("faq_back", "buttons.faq_back"), button("menu", "buttons.menu")],
    transitions: { faq_back: "categories", menu: "route_menu" },
  },
  {
    id: "need_auth",
    type: "buttons",
    messageKey: "faq.need_auth",
    buttons: [button("register", "access.register_title"), button("menu", "buttons.menu")],
    transitions: { register: "@auth", menu: "route_menu" },
  },
  {
    id: "route_menu",
    type: "branch",
    auto: true,
    autoAction: "session.routeMenu",
    transitions: { registered: "@menu", guest: "@menu" },
  },
]);

export const workflowDefinitions: Record<string, WorkflowDefinition> = {
  onboarding,
  register,
  access,
  resume,
  menu,
  more,
  auth,
  switch_applicant: switchApplicant,
  add_profile: addProfile,
  language,
  help,
  eligibility,
  application,
  benefit,
  grievance,
  anonymous_grievance: anonymousGrievance,
  track,
  faq,
};

export const KNOWN_NODE_TYPES = new Set([
  "text",
  "buttons",
  "list",
  "text_input",
  "lookup",
  "branch",
  "confirmation",
  "attachment",
  "persist",
  "result",
  "main_menu",
  "exit",
]);

export function validateWorkflows(
  definitions: Record<string, WorkflowDefinition>,
  submitActions: Set<string>,
  renderActions: Set<string>,
): string[] {
  const errors: string[] = [];
  for (const workflowDef of Object.values(definitions)) {
    if (!workflowDef.nodes[workflowDef.entryNodeId]) errors.push(`${workflowDef.key} missing entry`);
    for (const node of Object.values(workflowDef.nodes)) {
      if (!KNOWN_NODE_TYPES.has(node.type)) errors.push(`${node.id} bad type`);
      if (node.autoAction && !submitActions.has(node.autoAction)) errors.push(`${node.id} unknown ${node.autoAction}`);
      if (node.submitAction && !submitActions.has(node.submitAction)) errors.push(`${node.id} unknown ${node.submitAction}`);
      if (node.renderAction && !renderActions.has(node.renderAction)) errors.push(`${node.id} unknown ${node.renderAction}`);
      for (const target of Object.values(node.transitions)) {
        if (target.startsWith("@")) {
          if (!definitions[target.slice(1)]) errors.push(`${node.id} missing workflow ${target}`);
        } else if (!workflowDef.nodes[target]) {
          errors.push(`${node.id} missing node ${target}`);
        }
      }
    }
  }
  return errors;
}
