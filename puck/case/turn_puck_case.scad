// Turn Puck case: a 3D-printable enclosure for the Dial Counter turn puck.
//
// Fits: Adafruit 100 mm Massive Arcade Button (white), 24-LED NeoPixel ring (#1586),
//       Seeed XIAO ESP32-C3, MAX98357A I2S amp (#3006), 40 mm 4-ohm speaker (Adafruit #3968 or Ole Wolff OWS-4021TA-4),
//       1200 mAh LiPo (62 x 34 x 5 mm), 10 mm vibration disc (#1201),
//       mini round rocker switch (14.4 mm hole).
//
// Two parts:  part = "body"  (the base)   and   part = "lid"  (the top plate).
// Export each:  Design > Render (F6), then File > Export > Export as STL.
//
// MEASURE YOUR BUTTON FIRST
//   button_hole_d   outside diameter of the button's threaded body (under the dome), + 0.5 mm
//   switch_depth    how far the button + microswitch hang below the panel
//   switch_column_d how wide that part is (the centre is kept clear for it)
// The defaults are estimates: Adafruit doesn't publish these numbers as text.

/* [Which part] */
part = "both";              // "body", "lid" or "both"

/* [Button] */
button_hole_d   = 30;
switch_depth    = 38;
switch_column_d = 34;       // kept clear in the middle of the case

/* [LED ring] (Adafruit #1586: 65.6 mm outside, 52.3 mm inside) */
ring_od           = 65.6;
ring_id           = 52.3;
ring_slack        = 0.5;
ring_pocket_depth = 1.2;

/* [Case] */
case_d  = 124;              // outside diameter
wall    = 2.4;
floor_t = 2.4;
lid_t   = 3.0;
inner_h = max(42, switch_depth + 4);
lip_h   = 3;
fit     = 0.3;

/* [Hardware] */
screw_hole  = 2.6;          // M3 self-tapping pilot (4.0 for heat-set inserts)
screw_clear = 3.4;
boss_d      = 8;
foot_d      = 12.5;         // recess for stick-on rubber feet (use ~6 mm tall feet: the speaker fires downward)
foot_depth  = 0.8;

$fn = 96;

R  = case_d / 2;
Ri = R - wall;
body_h = floor_t + inner_h;
boss_r = Ri - boss_d / 2 + 1;
boss_angles = [45, 135, 225, 315];

// Where things sit on the floor (centre = under the button)
spk_d   = 40.6;  spk_pos   = [-(switch_column_d / 2 + spk_d / 2 + 1), 0];
amp_w   = 19;    amp_l     = 21;   amp_pos = [36, -22];    // MAX98357A breakout, taped down
motor_pos = [38, 14];
bat_l = 62; bat_t = 5.5; bat_y = sqrt(pow(Ri - 1, 2) - pow(bat_l / 2, 2)) - bat_t / 2 - 1;
xiao_w = 17.8; xiao_l = 21.0; xiao_standoff = 3;
xiao_y0 = -(Ri - 0.5);

// ---------------------------------------------------------------- body

module body() {
    difference() {
        union() {
            difference() {
                union() {
                    cylinder(r1 = R - 1.2, r2 = R, h = 1.2);
                    translate([0, 0, 1.2]) cylinder(r = R, h = body_h - 1.2);
                }
                translate([0, 0, floor_t]) cylinder(r = Ri, h = body_h);
            }
            for (a = boss_angles)
                rotate(a) translate([boss_r, 0, 0])
                    cylinder(d = boss_d, h = body_h - lip_h - 0.5);

            battery_slot();
            xiao_cradle();
            speaker_ring();
            amp_corners();
        }

        for (a = boss_angles)
            rotate(a) translate([boss_r, 0, floor_t + 2])
                cylinder(d = screw_hole, h = body_h);

        usb_opening();
        charge_window();
        switch_window();
        speaker_grille();
        motor_pocket();
        feet();
    }
}

// Battery stands on its long edge along a chord at the back (+y).
module battery_slot() {
    for (dy = [-(bat_t / 2) - 1.2, (bat_t / 2)])
        translate([-bat_l / 2 + 4, bat_y + dy, floor_t])
            cube([bat_l - 8, 1.2, 10]);
}

// XIAO lies flat at the front (-y), USB-C out through the wall.
module xiao_cradle() {
    for (sx = [-1, 1])
        translate([sx > 0 ? xiao_w / 2 + 0.3 : -xiao_w / 2 - 1.5, xiao_y0, floor_t])
            cube([1.2, xiao_l + 1, xiao_standoff + 2.5]);
    translate([-xiao_w / 2 - 1.5, xiao_y0 + xiao_l + 0.6, floor_t])
        cube([xiao_w + 3, 1.2, xiao_standoff + 2.5]);
    for (sx = [-1, 1])
        translate([sx * (xiao_w / 2 - 1.5) - 1.5, xiao_y0 + 2, floor_t])
            cube([3, xiao_l - 3, xiao_standoff]);
}

module usb_opening() {
    usb_z = floor_t + xiao_standoff + 1.6 + 1.6;
    translate([0, -R - 1, usb_z]) rotate([-90, 0, 0])
        hull() for (sx = [-1, 1]) translate([sx * 3.5, 0, 0]) cylinder(d = 6.5, h = wall + 4);
}

module charge_window() {
    translate([7.5, -R - 1, floor_t + xiao_standoff + 2.5]) rotate([-90, 0, 0])
        cylinder(d = 2, h = wall + 4);
}

// Power switch: round hole for a 14.4 mm snap-in mini rocker (Adam Tech SW-R3-1A-A-1-2).
// Set power_switch_d to match yours; it sits high so its body clears the amp and the XIAO.
power_switch_d = 14.4;
module switch_window() {
    rotate(-55) translate([Ri - 2, 0, floor_t + 24]) rotate([0, 90, 0])
        cylinder(d = power_switch_d, h = wall + 4);
}

// Speaker faces down onto a grille in the floor; a low ring keeps it centred.
module speaker_ring() {
    translate([spk_pos[0], spk_pos[1], floor_t])
        difference() {
            cylinder(d = spk_d + 2.4, h = 3);
            translate([0, 0, -1]) cylinder(d = spk_d, h = 5);
        }
}
module speaker_grille() {
    translate([spk_pos[0], spk_pos[1], -1]) {
        cylinder(d = 3, h = floor_t + 2);
        for (ring = [1 : 3])
            for (a = [0 : 360 / (ring * 6) : 359.9])
                rotate(a + ring * 10) translate([ring * 5.2, 0, 0]) cylinder(d = 3, h = floor_t + 2);
    }
    // a few slots low in the side wall next to the speaker, so sound gets out sideways too
    for (a = [165, 180, 195])
        rotate(a) translate([Ri - 1, 0, floor_t + 2])
            cube([wall + 3, 3, 8]);
}

// Four corner stops so the amp board can be taped down in the right place.
module amp_corners() {
    translate([amp_pos[0], amp_pos[1], floor_t - 0.5])
        for (sx = [-1, 1], sy = [-1, 1])
            translate([sx * (amp_w / 2 + 0.8) - 0.8, sy * (amp_l / 2 + 0.8) - 0.8, 0])
                cube([1.6, 1.6, 3]);
}

module motor_pocket() {
    translate([motor_pos[0], motor_pos[1], floor_t - 1.2]) cylinder(d = 10.6, h = 2);
}

module feet() {
    for (a = boss_angles)
        rotate(a) translate([R - 14, 0, -0.01]) cylinder(d = foot_d, h = foot_depth);
}

// ---------------------------------------------------------------- lid

module lid() {
    difference() {
        union() {
            cylinder(r = R, h = lid_t);
            translate([0, 0, -lip_h])
                difference() {
                    cylinder(r = Ri - fit, h = lip_h);
                    translate([0, 0, -1]) cylinder(r = Ri - fit - 2, h = lip_h + 2);
                }
        }
        translate([0, 0, -lip_h - 1]) cylinder(d = button_hole_d, h = lid_t + lip_h + 2);

        // LED ring pocket on the top face, centred under the dome
        translate([0, 0, lid_t - ring_pocket_depth])
            difference() {
                cylinder(d = ring_od + ring_slack, h = ring_pocket_depth + 1);
                translate([0, 0, -1]) cylinder(d = ring_id - ring_slack, h = ring_pocket_depth + 3);
            }

        // wire pass-through for the ring
        translate([0, -(ring_id + ring_od) / 4, -lip_h - 1])
            hull() for (sx = [-1, 1]) translate([sx * 3, 0, 0]) cylinder(d = 3.5, h = lid_t + lip_h + 2);

        for (a = boss_angles)
            rotate(a) translate([boss_r, 0, 0]) {
                translate([0, 0, -lip_h - 1]) cylinder(d = screw_clear, h = lid_t + lip_h + 2);
                translate([0, 0, lid_t - 1.8]) cylinder(d1 = screw_clear, d2 = 6.4, h = 1.81);
            }
        for (a = boss_angles)
            rotate(a) translate([boss_r, 0, -lip_h - 1]) cylinder(d = boss_d + 1, h = lip_h + 1);
    }
}

// ---------------------------------------------------------------- output

if (part == "body") {
    body();
} else if (part == "lid") {
    rotate([180, 0, 0]) translate([0, 0, -lid_t]) lid();   // flat top on the bed
} else {
    body();
    translate([case_d + 12, 0, lid_t]) rotate([180, 0, 0]) lid();
}
