using System.Text.Json.Nodes;

namespace VaccNav.Booklet.Reading;

/// <summary>Prompts and JSON schemas for the vision model. Transcribe, never interpret.</summary>
public static class Prompts
{
    private const string Rules = """
        Rules:
        - Copy exactly what is written. Do not interpret, translate, complete, correct or reformat anything.
        - Write "?" for every character you cannot read. Never guess.
        - Dates: copy the date column exactly as written (e.g. "19/1.16", "1977", "28.5.93", "?.06.2013").
          The EXP date printed on a label is its expiry date: put it only in label.exp, never in date_raw.
        - Labels may carry a barcode with a long number printed under it. Ignore the barcode and its digits: they are not
          the lot, not a date and not part of the product. The lot is only the text after "Lot:".
        - A label is only a printed vaccine sticker in the vaccine column. A stamp (a doctor's, practice's or pharmacy's
          name and address, often in a frame, in the stamp column) is never a label: ignore stamps and signatures.
        - Data minimisation: never read or output names, addresses, sex, allergies, remarks, stamp text or signatures.
        - legibility: "clear" if you are sure of every character of date and product, "partial" if some are uncertain,
          "illegible" if you cannot read the date or the product. Always give legibility.
        - Write compact JSON on one line, without indentation or line breaks.
        """;

    public const string Page = $$"""
        You transcribe one page of a Swiss paper vaccination booklet (German, French or Italian).
        Return JSON that matches the schema:
        - page_header: the printed title at the top of the page, verbatim (e.g. "Diphtherie · Tetanus · Pertussis · Poliomyelitis"), or null.
        - birthdate_raw: only on the personal-data page ("Persönliche Angaben", "Données personnelles"): the handwritten date of birth
          exactly as written. null on every other page.
        - rows: one item per filled row of the vaccination table, top to bottom. Skip empty rows. For each row:
          - row: 1-based position of the row in the table.
          - bbox: [x0, y0, x1, y1] of the whole row across all columns, relative to the image on a scale from 0 to 1000
            (0 = left/top edge, 1000 = right/bottom edge).
          - date_raw: the date column exactly as written.
          - product_raw: handwritten text in the vaccine column, verbatim, including lot numbers and notes such as "(recopié)",
            "lt. Pat" or "Booster". null if the column holds only a printed label.
          - label: if a printed sticker is glued into the row: brand (the biggest printed name, e.g. "Td-pur"), subtitle (the line
            under the brand, e.g. "Diphtérie-Tétanos"), lot (after "Lot:"), exp (after "EXP:"). Otherwise null.
          - notes_raw: only if there is other handwriting in the row that is neither the date nor the product (e.g. "1re dose",
            "2.", "1/2"); otherwise leave it out.
          - legibility: see rules.
        {{Rules}}
        """;

    public const string Row = $$"""
        The image shows one row of a table in a Swiss paper vaccination booklet (German, French or Italian), cut out and enlarged.
        Columns: date, vaccine / brand name / lot, stamp and signature.
        Return JSON that matches the schema:
        - date_raw: the date column exactly as written.
        - product_raw: handwritten text in the vaccine column, verbatim (including lot numbers and notes), or null if there is
          only a printed label.
        - label: if a printed sticker is in the row: brand, subtitle, lot, exp. Otherwise null.
        - notes_raw: only if there is other handwriting that is neither the date nor the product (e.g. "1re dose", "2.", "1/2");
          otherwise leave it out.
        - legibility: see rules.
        {{Rules}}
        """;

    private static JsonObject NullableString() => new() { ["type"] = new JsonArray("string", "null") };

    private static JsonObject LabelSchema() => new()
    {
        ["anyOf"] = new JsonArray(
            new JsonObject
            {
                ["type"] = "object",
                ["properties"] = new JsonObject
                {
                    ["brand"] = NullableString(),
                    ["subtitle"] = NullableString(),
                    ["lot"] = NullableString(),
                    ["exp"] = NullableString(),
                },
                ["required"] = new JsonArray("brand", "subtitle", "lot", "exp"),
            },
            new JsonObject { ["type"] = "null" }),
    };

    private static JsonObject RowProperties(bool withPosition)
    {
        var props = new JsonObject();
        if (withPosition)
        {
            props["row"] = new JsonObject { ["type"] = "integer" };
            props["bbox"] = new JsonObject { ["type"] = "array", ["items"] = new JsonObject { ["type"] = "number" }, ["minItems"] = 4, ["maxItems"] = 4 };
        }
        props["date_raw"] = NullableString();
        props["product_raw"] = NullableString();
        props["label"] = LabelSchema();
        props["notes_raw"] = NullableString();
        props["legibility"] = new JsonObject { ["type"] = "string", ["enum"] = new JsonArray("clear", "partial", "illegible") };
        return props;
    }

    /// <summary>
    /// Only notes_raw is optional (rarely present; left out instead of null saves tokens). product_raw and label must stay
    /// required: made optional, qwen3-vl:4b-instruct left the product out of every row. legibility stays required: a
    /// missing one would otherwise read as "clear".
    /// </summary>
    private static JsonArray RowRequired(bool withPosition)
    {
        var req = new JsonArray();
        if (withPosition) { req.Add("row"); req.Add("bbox"); }
        foreach (var f in new[] { "date_raw", "product_raw", "label", "legibility" }) req.Add(f);
        return req;
    }

    public static JsonObject PageSchema() => new()
    {
        ["type"] = "object",
        ["properties"] = new JsonObject
        {
            ["page_header"] = NullableString(),
            ["birthdate_raw"] = NullableString(),
            ["rows"] = new JsonObject
            {
                ["type"] = "array",
                ["items"] = new JsonObject { ["type"] = "object", ["properties"] = RowProperties(true), ["required"] = RowRequired(true) },
            },
        },
        ["required"] = new JsonArray("page_header", "birthdate_raw", "rows"),
    };

    public static JsonObject RowSchema() => new()
    {
        ["type"] = "object",
        ["properties"] = RowProperties(false),
        ["required"] = RowRequired(false),
    };
}
