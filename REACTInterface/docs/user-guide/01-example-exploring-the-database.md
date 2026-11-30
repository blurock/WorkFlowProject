# Example 1 — Exploring the Database

*WordPress Page Title:* **Example 1: Exploring Molecules, Reaction Patterns, Substructures & Mechanisms in REACTInterface**  
*Prerequisites:* Signed in to **REACTInterface** with the top scope bar set to **Combined** (or **System**).

---

## Goal

In this worked example, you will explore the chemistry database using **Explore & Inspect Data** and **Search Structure in Database**:
1. Look up a molecule (`butane`) and inspect its 2D structure, properties, and thermodynamics.
2. Navigate the 3-level **Reaction Patterns Tree**.
3. Inspect a chemical substructure and **Benson Groups**.
4. Browse stored mechanisms in **Mechanisms List**.
5. Search the database graphically by drawing a molecule in **Ketcher**.

---

## Part A: Look Up a Molecule (`butane`)

1. In the left sidebar under **Explore & Inspect Data**, click **Molecules List**.
2. Wait briefly for the catalog to load (the badge in the top-right shows how many items are loaded; you can click **Refresh Catalog List** at any time to reload).
3. In the **Search** box at the top of the **Molecules List** tab, type `butane`.
4. Click **`butane`** in the filtered list.

> **[Screenshot 1: Molecules List filtered for "butane" with the item count badge and search box visible]**

5. REACTInterface automatically switches to the **Information** tab and displays structured, collapsible section cards for `butane`:
   - **2D Molecular Structure** rendered interactively in **Ketcher**
   - **Electronic Properties & Shells**
   - **Atomic Radii, Electronegativity & Charge Factors**
   - **Alternative Names** (e.g., CHEMKIN / Short names) and **Thermodynamic Data** (NASA / Benson)

> **[Screenshot 2: Molecule Information tab for "butane" showing the Ketcher 2D preview and expanded property cards]**

> **Tip:** Each catalog item displays a subtle origin badge (**System** vs. **Personal**) so you can immediately tell whether you are viewing the shared baseline record or a personal override.

---

## Part B: Browse the 3-Level Reaction Patterns Tree

Unlike flat molecule lists, reaction patterns are organized hierarchically so you can find kinetics templates by reaction family:

1. In the left sidebar under **Explore & Inspect Data**, click **Reaction Patterns**.
2. On the **Reaction Patterns Tree** tab, expand a **Category Prefix** (Level 1), then expand a **Generalized Reaction Pattern Class** (Level 2), and click a specific **Reaction Pattern** (Level 3).
3. In the **Information** tab, inspect:
   - The **2D Reactants → Products** template in Ketcher
   - **Atom Correspondences** mapping reactant atoms to product atoms
   - **Forward & Reverse Arrhenius Rate Constants**

> **[Screenshot 3: Reaction Patterns Tree expanded to show Prefix → Class → Specific Pattern, plus the Information tab with Atom Correspondences]**

---

## Part C: Inspect Sub-Structures and Benson Groups

1. Click **Sub-Structures** under **Explore & Inspect Data**:
   - Use the search box to filter by substructure name (for example, an alkyl or peroxy radical motif).
   - Click any substructure to view its 2D graph (including meta-atoms such as `R`, `Q`, or `X`) in the **Information** tab.
2. Click **Benson Groups** under **Explore & Inspect Data**:
   - Browse the thermodynamic Benson group contribution tables used when estimating species enthalpy, entropy, and heat capacities.

> **[Screenshot 4: Sub-Structures Information tab showing a substructure with meta-atoms in Ketcher]**

---

## Part D: Browse Stored Mechanisms

1. Click **Mechanisms List** under **Explore & Inspect Data**.
2. At the top of the list, use the filter toggle buttons to switch between:
   - **Submechanisms (from Path)** — individual submechanisms generated for a molecule + pathway
   - **Combined Mechanisms** — unified mechanisms merged from multiple submechanisms
   - **All** — every stored production mechanism
3. Mechanisms are grouped by target molecule (e.g., `butane`). Use **Expand All** / **Collapse All** or click a molecule group to view its stored mechanisms and inspect their `.mech`, `.sdf`, `.thm`, and `.corrs` files.

> **[Screenshot 5: Mechanisms List showing the Submechanisms / Combined Mechanisms toggle and an expanded "butane" molecule group]**

---

## Part E: Graphical Search with Ketcher (Bonus)

If you know a molecule's structure rather than its database name:

1. In the left sidebar under **Database Operations**, click **Search Structure in Database**.
2. Draw the molecule (for example, `butane` or `1-pentene`) in the **Ketcher** 2D editor.
3. Click **Search Database** to run an exact graph isomorphism check against the active scope (`Combined`, `Personal`, or `System`) and retrieve the matching Database ID and Name.

> **[Screenshot 6: Search Structure in Database with a drawn molecule in Ketcher and the matched Database ID/Name result]**

---

## Expected Result

By completing this example, you can locate any molecule, substructure, reaction pattern, Benson group, or stored mechanism by **name**, **category tree**, or **drawn 2D structure**, and verify whether it belongs to the **System** baseline or your **Personal** workspace.

---

## Common Tips

- **Not seeing a molecule you expected?** Check the top scope bar — if it is set to **Personal**, switch to **Combined** or **System** and click **Refresh Catalog List**.
- **Want to edit a System molecule?** Because System records are read-only, customize or store your version into your **Personal** scope (covered in **Example 2 — Adding Molecules**).
