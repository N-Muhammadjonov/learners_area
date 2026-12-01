from app.step38_content_validation import map_diagram, parse


def test_map_schema_copies_only_documented_attributes():
    data = {
        "label": "Synthetic floor plan",
        "viewBox": [0, 0, 10, 10],
        "shapes": [{"tag": "rect", "x": 1, "y": 2, "width": 3, "height": 4,
                    "stroke": "#404040", "data-note": "fixture-only"}],
        "extra": "fixture-only",
    }
    issues = []
    result = parse(data, map_diagram, "mapDiagram", issues)
    assert issues == []
    assert result == {
        "label": "Synthetic floor plan",
        "viewBox": [0, 0, 10, 10],
        "shapes": [{"tag": "rect", "x": 1, "y": 2, "width": 3, "height": 4, "stroke": "#404040"}],
    }


def test_map_schema_rejects_invalid_shape_geometry():
    issues = []
    parse({"label": "Fixture", "viewBox": [0, 0, 10, 10],
           "shapes": [{"tag": "circle", "r": -1}]}, map_diagram, "mapDiagram", issues)
    assert [item["path"] for item in issues] == ["mapDiagram.shapes.0.r"]
