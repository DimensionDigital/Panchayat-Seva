# Board demonstration

Use two phones that are listed in `AUTHORIZED_TEST_RECIPIENTS`, or one phone if you re-seed it onto one profile at a time. Do not use a personal identity number. The IDs below are fictional.

## Profiles

| Demo ID | Name | Applications | Benefit record |
| --- | --- | --- | --- |
| DEMO-1001 | Smt. Anjali Demo, Demo Haripur | `APP-1001-HSG` approved, `APP-1001-EMP` submitted | Housing benefit `BEN-HSG-1001` delivered |
| DEMO-1002 | Shri Bikash Demo, Demo Niladri | `APP-1002-WAT` under verification, `APP-1002-HSG` rejected, `APP-1002-EMP` completed | Drinking-water benefit `BEN-WAT-1002` delivered |
| DEMO-1003 | Smt. Chhaya Demo | `APP-1003-HSG` | Employment benefit. Not mapped to a board phone. Looking it up from another profile returns the same “not found” result as a missing reference. |

## Suggested path for DEMO-1001

1. Send Hi.
2. Choose English or ଓଡ଼ିଆ.
3. Agree to the demonstration notice.
4. Enter `DEMO-1001` and confirm the displayed name and village.
5. Scheme Eligibility, Housing help. Answer No, Below, and Village. The result is potentially eligible and says it is demonstration guidance.
6. Repeat a scheme and answer Yes to the pucca-house question. The result is criteria not satisfied.
7. Repeat drinking water and choose Not sure. The result is insufficient information.
8. Application Status. `APP-1001-HSG` is approved. Enter `APP-1003-HSG`. It is not shown.
9. Previous Benefits. Housing shows `BEN-HSG-1001`. Employment has no matching record. Legacy pension says verification is unavailable.
10. Register Grievance. Choose drinking water, the Khordha sample, Bhubaneswar Block, Demo Haripur GP, and Demo Haripur. The block note says this is not Bhubaneswar Municipal Corporation. Describe the sample issue, attach the sample photo or skip, review, and confirm.
11. Read the grievance reference in WhatsApp.
12. On `http://127.0.0.1:3000`, sign in as the grievance officer. Open the grievance, move it to assigned, then in progress, then resolved, with a public remark.
13. In WhatsApp, Track Grievance and enter the reference. The status and remark are the database values.
14. If sending is enabled and the 24-hour window is open, the phone also receives the status notice. If sending is off, the notice is stored as deferred and tracking still shows the update.

Send Hi in the middle of a form. It restarts the conversation and does not submit the grievance. Pressing an old button after a new message asks the tester to use the latest choice.

A second phone mapped to `DEMO-1002` should see Bikash Demo’s applications and the water benefit, and should not see Anjali Demo’s grievance.
