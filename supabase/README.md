# accounts, friends and times

The site stays a set of plain files on Vercel. Supabase holds the accounts.

## set up (once)
1. At supabase.com, make a project on the free plan.
2. **SQL Editor**: paste all of `setup.sql` and run it. It's safe to run again later.
3. **Authentication > Sign In / Providers > Email**: turn **Confirm email** off and save. Names stand in for email addresses here, so a confirmation could never arrive.
4. **Project Settings > API Keys**: copy the **publishable** key (`sb_publishable_…`), and the project URL (`https://….supabase.co`). Never use the secret key.
5. Put both in `quiet-time/online-config.js`, then deploy.

Don't change the project URL afterwards (a custom domain, say): accounts are tied to it.

## looking after it
- **Close sign-ups** once your friends are in: Authentication > Sign In / Providers > turn off **Allow new users to sign up**. Until then, anyone who finds the site can make an account.
- **A forgotten password**: there is no reset email. Run this in the SQL Editor, with their name and a new password:
  ```sql
  update auth.users set encrypted_password = extensions.crypt('new password', extensions.gen_salt('bf')) where email like 'theirname@%';
  ```
- **Remove someone**: delete them under Authentication > Users. Their friends and times go too.
- Free projects pause after a week or so without use; wake yours from the Supabase dashboard.
