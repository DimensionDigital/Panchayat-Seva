# Workflows

Definitions are version 1 in `apps/api/src/workflow/definitions.ts`. The engine supports text, reply buttons, list selection, validated text, data lookup, conditional branch, confirmation, optional attachment, persistence, result, return to the main menu, and exit.

Navigation words such as Hi, Back, Exit, and Main Menu are handled before a text field is saved, in English and Odia. Button routing uses the action id, not the translated label.

| Key | Purpose |
| --- | --- |
| onboarding | Language, demonstration notice, consent |
| access | Unregistered menu: Register, Anonymous Complaint, Track Grievance |
| auth | Unique ID lookup, OTP challenge, profile confirmation |
| resume | Returning registered tester |
| menu | Registered services plus More |
| more | FAQ, Switch Profile, Add Citizen Profile, language, help, exit |
| language | Change language without repeating registration |
| help | Help text, notification opt-in or opt-out, and a support request |
| eligibility | Scheme questions and a deterministic result (verified profile only) |
| application | Owned application lookup |
| benefit | Facility lookup for the signed-in demo identity |
| grievance | Registered complaint with address autofill or structured/guided location |
| anonymous_grievance | Anonymous complaint; structured text template or guided steps |
| track | Guest reference lookup or verified active-grievance list |
| faq | FAQ under More after registration |

WhatsApp Flows are not published on the pilot Meta account. Complaint collection priority is structured text template → guided step-by-step questions.

The main menu list uses the row title Previous Benefits. The row description says previous benefit verification.

## Schemes

All three are fictional and are labelled as demonstrations. They are not PMAY, MGNREGA, or Jal Jeevan Mission rules.

- Housing help (`DEMO-HSG-01`): no pucca house, income below the sample threshold, and a sample village residence.
- Employment help (`DEMO-EMP-01`): willing, marked adult, and no other sample household member already holding the benefit.
- Drinking water (`DEMO-WAT-01`): no functional tap, and the household is in the sample village.

An unanswered question or a “not sure” answer is insufficient information. It is never treated as eligible. A failed rule is “criteria not satisfied”. The reply includes which rules matched and states that the result is demonstration guidance.

## Locations

The sample hierarchy is Khordha district, Bhubaneswar Block, two gram panchayats, and four villages. Citizens may type any district, block, Gram Panchayat, and village. A catalog ID is stored only when the typed name uniquely matches the sample list. Bhubaneswar Block is labelled as a demonstration sample and is not Bhubaneswar Municipal Corporation.

## Grievance categories

Drinking water, rural infrastructure, scheme complaint, sanitation, and other. Each category is routed to a fictional office. These categories are not a statement of departmental jurisdiction.
