# Set up email

The shop sends sign-in codes and codes for a new password by email. The settings are in `backend/.env`. To change the email service later, only change these settings and restart the backend.

| `PONOLIR_EMAIL_PROVIDER` | Use it for |
|---|---|
| empty | Your own computer. Codes are written in the backend's terminal |
| `outlook` | A Microsoft 365 **work** mailbox |
| `smtp` | Any other service: Amazon SES, Brevo, Zoho, Hostinger and so on |

A free personal address (`@outlook.com`, `@hotmail.com`) does not work with either choice. Microsoft does not let websites sign in to those mailboxes with a password.

## Outlook

You need a Microsoft 365 administrator for steps 1 to 4.

1. Open https://entra.microsoft.com, go to **App registrations** and choose **New registration**. Name it `Ponolir email`, keep the other choices as they are and choose **Register**.
2. On the app's **Overview** page, copy the **Directory (tenant) ID** and the **Application (client) ID**.
3. Go to **Certificates & secrets**, choose **New client secret** and copy its **Value** (not the Secret ID). It is shown only once. Note the day it expires: emails stop on that day unless you make a new one.
4. Go to **API permissions**, choose **Add a permission**, **Microsoft Graph**, **Application permissions**, tick **Mail.Send** and add it. Then choose **Grant admin consent**.
5. Fill in `backend/.env`:

   ```
   PONOLIR_EMAIL_PROVIDER=outlook
   PONOLIR_EMAIL_FROM=shop@your-company.com
   PONOLIR_OUTLOOK_TENANT_ID=the Directory (tenant) ID
   PONOLIR_OUTLOOK_CLIENT_ID=the Application (client) ID
   PONOLIR_OUTLOOK_CLIENT_SECRET=the secret's Value
   ```

`PONOLIR_EMAIL_FROM` must be a real mailbox in the same Microsoft 365. Customers see that mailbox's own name as the sender.

### Before the shop opens: allow only one mailbox

With step 4 the app can send as **every** mailbox in the company. To allow only the shop's mailbox, an Exchange administrator runs this in Exchange Online PowerShell. Take both IDs from **Enterprise applications** in Entra, not from App registrations. `shop` is the mailbox's alias.

```powershell
New-ServicePrincipal -AppId <Application ID> -ObjectId <Object ID> -DisplayName "Ponolir email"
New-ManagementScope -Name "Ponolir mailbox" -RecipientRestrictionFilter "Alias -eq 'shop'"
New-ManagementRoleAssignment -App <Object ID> -Role "Application Mail.Send" -CustomResourceScope "Ponolir mailbox"
Test-ServicePrincipalAuthorization -Identity <Object ID> -Resource shop@your-company.com
```

The last line must show `InScope` as `True` for the shop's mailbox and `False` for any other. Then **remove** Mail.Send under API permissions in Entra, because otherwise it still allows every mailbox. Changes take 30 minutes to 2 hours. See [Microsoft's guide](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac).

## Another service (SMTP)

The service's help page lists these values:

```
PONOLIR_EMAIL_PROVIDER=smtp
PONOLIR_EMAIL_FROM=shop@your-company.com
PONOLIR_EMAIL_FROM_NAME=Ponolir
PONOLIR_SMTP_HOST=smtp.example.com
PONOLIR_SMTP_PORT=587
PONOLIR_SMTP_USERNAME=...
PONOLIR_SMTP_PASSWORD=...
```

The connection is always encrypted. Use port 465 or 587, whichever the service lists. If a value contains `#` or spaces, put it in single quotes.

Do not use this choice for Outlook. Microsoft starts to [switch off passwords for SMTP](https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835) in January 2027.

## Check it

```bash
cd backend
uv run python -m app.cli test-email
```

Then restart the backend, so that it reads the new settings.

| What you see | What to do |
|---|---|
| `also needs PONOLIR_...` | That line in `.env` is still empty |
| `AADSTS7000215` | The secret is wrong. Copy its Value, not its ID |
| `AADSTS7000222` | The secret has expired. Make a new one |
| `AADSTS700016` or `AADSTS90002` | The client ID or the tenant ID is wrong |
| `ErrorAccessDenied` | Admin consent is missing, or this mailbox is not allowed. New permissions can take up to 2 hours |
| `ErrorInvalidUser` | `PONOLIR_EMAIL_FROM` is not a mailbox in this Microsoft 365 |
| `SMTPAuthenticationError` | The SMTP username or password is wrong |
| Accepted, but nothing arrives | Look in the spam folder, and check the domain's SPF and DKIM records with the email service |
