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
        - Data minimisation: never read or output names, addresses, sex, allergies, remarks, stamp text or signatures.
        - legibility: "clear" if you are sure of every character of date and product, "partial" if some are uncertain,
          "illegible" if you cannot read the date or the product.
        """;

    public const string Page = $$"""
        You transcribe one page of a Swiss paper vaccination booklet (German, French or Italian).
        Return JSON that matches the schema:
        - page_header: the printed title at the top of the page, verbatim (e.g. "Diphtherie · Tetanus · Pertussis · Poliomyelitis"), or null.
        - birthdate_raw: only on the personal-data page ("Persönliche Angaben", "Données personnelles"): the handwritten date of birth
          exactly as written. null on every other page.
        - rows: one item per filled row of the vaccination table, top to bottom. Skip empty rows. For each row:
          - row: 1-based position of the row in the table.
          - bbox: [x0, y0, x1, y1] of the whole row across all columns, as fractions from 0 to 1 of the image width and height.
          - date_raw: the date column exactly as written.
          - product_raw: handwritten text in the vaccine column, verbatim, including lot numbers and notes such as "(recopié)",
            "lt. Pat" or "Booster". null if the column holds only a printed label.
          - label: if a printed sticker is glued into the row: brand (the biggest printed name, e.g. "Td-pur"), subtitle (the line
            under the brand, e.g. "Diphtérie-Tétanos"), lot (after "Lot:"), exp (after "EXP:"). Otherwise null.
          - notes_raw: other handwriting in the row that is neither the date nor the product (e.g. "1re dose", "2.", "1/2"), else null.
          - stamp: true if a stamp is present. signature: true if a handwritten signature is present.
          - legibility: see rules.
        {{Rules}}
        """;

    public const string Row = $$"""
        The image shows one row of a table in a Swiss paper vaccination booklet (German, French or Italian), cut out and enlarged.
        Columns: date, vaccine / brand name / lot, stamp and signature.
        Return JSON that matches the schema:
        - date_raw: the date column exactly as written.
        - product_raw: handwritten text in the vaccine column, verbatim (including lot numbers and notes), or null if there is only a printed label.
        - label: if a printed sticker is in the row: brand, subtitle, lot, exp. Otherwise null.
        - notes_raw: other handwriting that is neither the date nor the product (e.g. "1re dose", "2.", "1/2"), else null.
        - stamp, signature: true if present.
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
        props["stamp"] = new JsonObject { ["type"] = "boolean" };
        props["signature"] = new JsonObject { ["type"] = "boolean" };
        props["legibility"] = new JsonObject { ["type"] = "string", ["enum"] = new JsonArray("clear", "partial", "illegible") };
        return props;
    }

    private static JsonArray RowRequired(bool withPosition)
    {
        var req = new JsonArray();
        if (withPosition) { req.Add("row"); req.Add("bbox"); }
        foreach (var f in new[] { "date_raw", "product_raw", "label", "notes_raw", "stamp", "signature", "legibility" }) req.Add(f);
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
