# Quick Start & Workspace Basics

*WordPress Page Title:* **Getting Started with REACTInterface: Sign-In & Workspace Basics**  
*Target Audience:* Chemists, kinetics researchers, and students using the REACT Cloud web application.  
*Live Application URL:* `https://reactcloud-315685320181.europe-west1.run.app`

---

## Goal

By the end of this guide, you will be able to:
1. Sign in to **REACTInterface** and manage your active session.
2. Understand the difference between **Combined**, **Personal**, and **System** database scopes.
3. Navigate the **REACT Workflows** sidebar and top toolbar.

---

## Step 1: Sign In to REACTInterface

1. Open **REACTInterface** in your web browser (`https://reactcloud-315685320181.europe-west1.run.app`).
2. On the **Authorized User Sign-In** card, choose any of the supported sign-in methods:
   - **Continue with Google**
   - **Continue with GitHub**
   - **Continue with Facebook**
   - **Email & Password** (use the **Sign In**, **Register**, or **Reset Password** tabs below the divider)

> **[Screenshot 1: Landing Page — Authorized User Sign-In card showing Google, GitHub, Facebook, and Email/Password options]**

Once signed in, you are taken directly to the **REACTInterface Dashboard**.

---

## Step 2: Understand the Top Navigation Bar

At the top of the dashboard, five controls are always available:

> **[Screenshot 2: Top Navigation Bar with numbered callouts for Scope Switcher, Execution Logs, User Profile, Session Timer, and Sign Out]**

### 1. The Global Data Scope Bar (`Combined` | `Personal` | `System`)
REACT Cloud separates the shared read-only baseline chemistry database from your own private workspace:

| Scope Button | What You See | When to Use It |
| :--- | :--- | :--- |
| **Combined** *(Default)* | Merges **System** baseline objects with your **Personal** objects. If you customize a System molecule or pathway under the same name, your Personal version automatically takes precedence. | Everyday work — browsing, running submechanisms, and checking whether a molecule already exists anywhere. |
| **Personal** | Shows **only** objects you have created, imported, or customized in your own workspace. | Reviewing your own additions, testing new species, or checking if a structure is in your personal database. |
| **System** | Shows **only** the read-only shared baseline catalog maintained by the system administrator. | Checking the canonical reference molecules, substructures, and reaction patterns. |

> **Tip:** System objects are protected against accidental deletion or overwrite. When you store a new molecule, reaction pattern, or pathway as a researcher, it is safely saved in your **Personal** workspace.  
> *(Administrators also see a `Write: Personal | Write: System` toggle in the top bar to control where newly stored objects are written.)*

### 2. Execution Logs
Click **Execution Logs** *(or **Logs & Security Admin** for administrators)* to open the hierarchical **Execution Tree**, inspect raw `chemdb` console logs and output files, or prune older repeated runs.

### 3. Admin Panel *(Administrators Only)*
Click **Admin Panel** to run **Verify Integrity** audits, browse structural catalog summaries, or **Dump & Recover** database snapshots (Canonical JSON or Scientific ASCII).

### 4. User Profile & Role Badge
Displays your account name and role (`RESEARCHER`, `VIEWER`, or `ADMIN`).

### 5. Session Timer Chip & Sign Out
The green pill next to your profile shows your remaining authentication session time. Click it at any time to extend your session, or click the exit icon on the far right to **Sign Out**.

---

## Step 3: Navigate the REACT Workflows Sidebar

The left sidebar organizes every task into four collapsible sections:

> **[Screenshot 3: Left Sidebar showing the four accordion sections — Explore & Inspect Data, Database Operations, Create & Generate, and Simulation & Kinetics]**

1. **Explore & Inspect Data (`EXPLORE`)** — Read-only browsing and inspection:
   - **Molecules List**
   - **Reaction Patterns**
   - **Sub-Structures**
   - **Benson Groups**
   - **Mechanisms List**
2. **Database Operations (`DATABASE`)** — Searching, batch importing, and administration:
   - **Search Structure in Database** (draw a 2D structure in Ketcher to find exact graph matches)
   - **Read, Check & Store Database Input** (3-step file import for molecules, substructures, reaction patterns, and pathways)
   - **Administration Panel** (integrity checks and database dump/recovery)
3. **Create & Generate (`CREATE`)** — Mechanism generation and authoring tools:
   - **Submechanism from Path**, **Submechanism Path Set**, **Manage Path Sets**, **Combine Submechanisms**
   - **Test Reaction Pattern**, **Reaction Pattern Generator**, **Mechanism Pathway Creator**
   - **Molecule Creator & Editor** (draw 2D molecules in Ketcher with alternative names and thermodynamics)
4. **Simulation & Kinetics (`FUTURE`)** — Planned shock-tube ignition delay and laminar flame speed simulators.

---

## Next Step

Continue to **[Example 1 — Exploring the Database](./01-example-exploring-the-database.md)** to walk through inspecting molecules, reaction patterns, substructures, and generated mechanisms.
