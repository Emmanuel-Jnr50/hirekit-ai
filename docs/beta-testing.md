# HireKit beta tester guide

Thanks for testing HireKit. The goal is simple: find out whether the core flow
(upload a CV â†’ paste a job â†’ get a useful kit) actually works for real people
before we add payments.

## What HireKit does

It turns one CV plus one job posting into four things:

1. A tailored CV
2. A cover letter
3. A match score with honest skill gaps
4. Five likely interview questions with natural answers

It never invents experience. Anything the job asks for that is missing from your
CV is flagged as a gap instead.

## Before you start

- Use a real CV (PDF or DOCX, max 4MB).
- Pick one real job you would actually apply to.
- Set aside 10â€“15 minutes.

## Try this flow

1. **Create an account** (email or Google).
2. **Upload your CV** on the dashboard and check the parsed summary.
3. **Generate a kit**:
   - paste a job link (LinkedIn, Jobberman, Greenhouse, Lever, Ashby, Workable,
     SmartRecruiters, or a company careers page), or
   - switch to **Paste description** if a site blocks the link reader.
4. **Review all four tabs**: Tailored CV, Cover letter, Match score, Interview prep.
5. **Edit something** (a CV line or an interview answer), click **Save edits**,
   then refresh to confirm it stuck.
6. **Copy a tab** and paste it somewhere to check the formatting. Then click
   **Download** on the Tailored CV tab and confirm the downloaded `.txt` does not
   include the â€œGaps to addressâ€ note (it still appears in the app preview).
7. **Delete a past kit** from the dashboard.
8. **Tap the Feedback button** (bottom-right) and tell us what happened.

## What we most want to know

- Did generation finish, and roughly how long did it take?
- Was the tailored CV accurate? Did it invent anything it shouldn't have?
- Did the job link read correctly? If not, which site was it?
- Was anything confusing, broken, or hard to use on your phone?

## Known limitations

- Some large boards (Indeed, Glassdoor, Workday) block automated reading â€” use
  **Paste description** for those.
- Generation can take up to about a minute. The button shows â€œWriting your kitâ€¦â€.
- During beta there is no paywall and no card. The dashboard shows â€œUnlimitedâ€.
- Anti-abuse limits: 10 kits/hour, 10 CV uploads/hour, 30 job-link checks/hour.

## Privacy

- Your CV is stored in a private Supabase storage bucket and used only to
  generate your kits.
- You can delete kits yourself from the dashboard.
- Ask us to delete your account and CV at any time.

## Short invite message you can copy

> Iâ€™m testing a small tool that turns one CV + one job posting into a tailored
> CV, cover letter, match score and interview prep. Could you try it with a real
> job youâ€™re interested in? It takes ~10 minutes, itâ€™s free during beta, and
> thereâ€™s a Feedback button in the app. Link: <your deployment URL>
