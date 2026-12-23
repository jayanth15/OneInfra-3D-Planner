import unittest
from unittest.mock import patch

from app.mcp_server import import_drawing_draft
from app.plan_ops import auto_fix_plan, build_empty_plan
from app.schemas import ArchitecturalPlanDocument
from app.wall_gen import compile_floor
from app.validator import validate_plan


def drawing():
    doc = build_empty_plan(plot_width_ft=30, plot_length_ft=40, floors=1).model_dump()
    area = doc["floors"][0]["built_up_area"]
    area["spaces"] = [dict(id="hall", name="Hall", type="living",
                           position=dict(x_ft=3.125, z_ft=4),
                           size=dict(width_ft=12, length_ft=10))]
    area["custom_walls"] = [dict(
        id="north", start=dict(x_ft=3.125, z_ft=4), end=dict(x_ft=15.125, z_ft=4),
        kind="exterior", height_ft=10, thickness_in=7.5,
        windows=[dict(id="w", offset_ft=5.125, width_ft=4, height_ft=4,
                      sill_height_ft=3, kind="window")])]
    return ArchitecturalPlanDocument.model_validate(doc)


class DrawingTest(unittest.TestCase):
    def test_west_road_and_return_stair(self):
        doc = drawing()
        doc.plot.road.side = "W"
        doc.plot.length_ft = 12
        doc.plot.setbacks_ft.front = 7
        doc.plot.setbacks_ft.back = 6
        doc.plot.setbacks_ft.left = doc.plot.setbacks_ft.right = 0
        area = doc.floors[0].built_up_area
        area.footprint = type(area.footprint)(x_ft=7,z_ft=0,width_ft=17,length_ft=12)
        upper = doc.floors[0].model_copy(deep=True)
        upper.id, upper.level_index = "upper", 1
        doc.floors.append(upper)
        from app.schemas import StairSpec, SpaceSpec
        rect = dict(position=dict(x_ft=8,z_ft=2),size=dict(width_ft=12,length_ft=6))
        area.stairs = [StairSpec(id="up",direction="W",**rect)]
        upper.built_up_area.spaces = [SpaceSpec(id="well",name="Stair",type="cutout",**rect)]
        codes = {issue.code for issue in validate_plan(doc).issues}
        self.assertFalse(codes & {"STAIR_MISALIGNED","SETBACK_VIOLATION","SETBACK_EXCEEDS_PLOT"})
        upper.built_up_area.spaces[0].size.width_ft = 5
        self.assertIn("STAIR_MISALIGNED", {i.code for i in validate_plan(doc).issues})

    def test_trace(self):
        doc = drawing()
        with patch("app.mcp_server._unique_slug", return_value="test"), \
             patch("app.mcp_server._save_project_plan") as save:
            import_drawing_draft("Trace", doc)
        _, project, plan = save.call_args.args
        self.assertEqual(project.status, "draft")
        self.assertFalse(doc.floors[0].traced)
        self.assertGreater(len(compile_floor(doc.floors[0]).walls), 1)
        loaded = ArchitecturalPlanDocument.model_validate_json(plan.model_dump_json())
        floor = compile_floor(loaded.floors[0])
        self.assertEqual(len(floor.walls), 1)
        self.assertEqual(floor.walls[0].x1, 3.125)
        self.assertEqual(floor.openings[0].offset_ft, 5.125)
        self.assertEqual(auto_fix_plan(loaded), (loaded, 0))

    def test_missing_thickness(self):
        data = drawing().model_dump()
        del data["floors"][0]["built_up_area"]["custom_walls"][0]["thickness_in"]
        with self.assertRaisesRegex(ValueError, "thickness_in"):
            import_drawing_draft("Trace", ArchitecturalPlanDocument.model_validate(data))
