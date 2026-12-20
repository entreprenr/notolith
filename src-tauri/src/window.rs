use crate::settings;
use serde::{Deserialize, Serialize};
use std::{path::PathBuf, sync::Mutex};
use tauri::{
    App, AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalRect, RunEvent,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

type Position = PhysicalPosition<i32>;
type Size = LogicalSize<f64>;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
struct Placement {
    position: Option<Position>,
    size: Size,
    maximized: bool,
}

struct Screen {
    area: PhysicalRect<i32, u32>,
    scale: f64,
}

impl Screen {
    fn from_monitor(monitor: Monitor) -> Self {
        Self {
            area: *monitor.work_area(),
            scale: monitor.scale_factor(),
        }
    }

    fn logical_overlap(&self, position: Position, size: Size) -> f64 {
        let size = size.to_physical::<f64>(self.scale);
        let width = (position.x as f64 + size.width)
            .min(self.area.position.x as f64 + self.area.size.width as f64)
            - position.x.max(self.area.position.x) as f64;
        let height = (position.y as f64 + size.height)
            .min(self.area.position.y as f64 + self.area.size.height as f64)
            - position.y.max(self.area.position.y) as f64;
        (width.max(0.0) / self.scale) * (height.max(0.0) / self.scale)
    }

    fn fit_size(&self, size: &mut Size, minimum: Size) {
        let available = self.area.size.to_logical::<f64>(self.scale);
        size.width = size.width.min(available.width).max(minimum.width);
        size.height = size.height.min(available.height).max(minimum.height);
    }

    fn fit(&self, placement: &mut Placement, minimum: Size) {
        self.fit_size(&mut placement.size, minimum);
        let size = placement.size.to_physical::<u32>(self.scale);
        let horizontal = self.area.size.width.saturating_sub(size.width);
        let vertical = self.area.size.height.saturating_sub(size.height);
        let origin = self.area.position;
        let position = placement.position.unwrap_or_else(|| {
            Position::new(
                origin.x.saturating_add_unsigned(horizontal / 2),
                origin.y.saturating_add_unsigned(vertical / 2),
            )
        });
        placement.position = Some(Position::new(
            position
                .x
                .clamp(origin.x, origin.x.saturating_add_unsigned(horizontal)),
            position
                .y
                .clamp(origin.y, origin.y.saturating_add_unsigned(vertical)),
        ));
    }
}

impl Placement {
    fn restore(&mut self, screens: &[Screen], minimum: Size, can_move: bool) {
        if !can_move {
            // The Wayland compositor can place the window on any connected screen.
            for screen in screens {
                screen.fit_size(&mut self.size, minimum);
            }
            return;
        }
        let mut target = screens.first();
        let mut largest = 0.0;
        if let Some(position) = self.position {
            for screen in screens {
                let overlap = screen.logical_overlap(position, self.size);
                if overlap > largest {
                    largest = overlap;
                    target = Some(screen);
                }
            }
        }
        if largest == 0.0 {
            self.position = None;
        }
        if let Some(screen) = target {
            screen.fit(self, minimum);
        }
    }

    fn capture(&mut self, window: &WebviewWindow, can_move: bool) -> tauri::Result<()> {
        if window.is_minimized()? || window.is_fullscreen()? {
            return Ok(());
        }
        self.maximized = window.is_maximized()?;
        if !self.maximized {
            let size = window.inner_size()?;
            if size.width > 0 && size.height > 0 {
                self.size = size.to_logical(window.scale_factor()?);
                if can_move {
                    self.position = Some(window.outer_position()?);
                }
            }
        }
        Ok(())
    }
}

struct WindowState {
    path: PathBuf,
    previous: Option<String>,
    placement: Mutex<Placement>,
    can_move: bool,
}

impl WindowState {
    fn load(path: PathBuf, default: Placement, can_move: bool) -> crate::Result<Self> {
        let previous = settings::read(&path)?;
        let placement = match &previous {
            Some(text) => settings::parse(&path, text)?,
            None => default,
        };
        Ok(Self {
            path,
            previous,
            placement: Mutex::new(placement),
            can_move,
        })
    }

    fn capture(&self, app: &AppHandle) {
        if let Some(window) = app.get_webview_window("main") {
            let mut placement = self.placement.lock().unwrap();
            if let Err(error) = placement.capture(&window, self.can_move) {
                eprintln!("Could not read window state: {error}");
            }
        }
    }

    fn save(&self) -> crate::Result<()> {
        let placement = *self.placement.lock().unwrap();
        settings::write(&self.path, &placement, self.previous.as_deref())?;
        Ok(())
    }
}

#[cfg(target_os = "linux")]
fn supports_position(app: &App) -> bool {
    use raw_window_handle::{HasDisplayHandle, RawDisplayHandle};
    matches!(
        app.display_handle().map(|handle| handle.as_raw()),
        Ok(RawDisplayHandle::Xlib(_) | RawDisplayHandle::Xcb(_))
    )
}

#[cfg(not(target_os = "linux"))]
fn supports_position(_: &App) -> bool {
    true
}

fn screens(app: &App) -> Vec<Screen> {
    let mut monitors = app.available_monitors().unwrap_or_default();
    if let Ok(Some(primary)) = app.primary_monitor() {
        monitors.sort_by_key(|monitor| monitor.position() != primary.position());
    }
    monitors
        .into_iter()
        .map(Screen::from_monitor)
        .filter(|screen| screen.area.size.width > 0 && screen.area.size.height > 0)
        .collect()
}

#[cfg(target_os = "linux")]
fn wait_for_webview_paint(window: &WebviewWindow) -> tauri::Result<()> {
    use gtk::{cairo::Region, glib::ControlFlow, prelude::*};

    // WebKitGTK starts painting only after mapping. Clip the first few frames to
    // keep the empty native background off screen while the image is composited.
    let widget = window.gtk_window()?;
    widget.shape_combine_region(Some(&Region::create()));
    let frames = std::cell::Cell::new(0);
    widget.add_tick_callback(move |widget, _| {
        frames.set(frames.get() + 1);
        if frames.get() < 4 {
            return ControlFlow::Continue;
        }
        widget.shape_combine_region(None);
        ControlFlow::Break
    });
    Ok(())
}

pub fn create(app: &App) -> tauri::Result<()> {
    let config = &app.config().app.windows[0];
    let default = Placement {
        size: Size::new(config.width, config.height),
        position: None,
        maximized: false,
    };
    let can_move = supports_position(app);
    let state = settings::directory(app.handle())
        .and_then(|directory| WindowState::load(directory.join("window.json"), default, can_move));
    let mut placement = match &state {
        Ok(state) => *state.placement.lock().unwrap(),
        Err(error) => {
            eprintln!("Could not load window settings: {error}");
            default
        }
    };
    let screens = screens(app);
    if screens.is_empty() {
        placement.position = None;
        placement.size = default.size;
    }
    placement.restore(
        &screens,
        Size::new(
            config.min_width.unwrap_or_default(),
            config.min_height.unwrap_or_default(),
        ),
        can_move,
    );
    let builder = WebviewWindowBuilder::from_config(app, config)?
        .inner_size(placement.size.width, placement.size.height)
        .background_color(tauri::window::Color(252, 218, 150, 255))
        .visible(false);
    #[cfg(target_os = "linux")]
    let builder = builder.data_directory(crate::data::webview_profile(app)?);
    let window = builder.build()?;
    #[cfg(target_os = "linux")]
    wait_for_webview_paint(&window)?;
    #[cfg(target_os = "linux")]
    if let Err(error) = window.set_icon(tauri::include_image!("icons/128x128.png")) {
        eprintln!("Could not set Notolith window icon: {error}");
    }
    if let Ok(state) = state {
        *state.placement.lock().unwrap() = placement;
        app.manage(state);
    }
    if let Some(position) = placement.position.filter(|_| can_move) {
        if let Err(error) = window.set_position(position) {
            eprintln!("Could not position window: {error}");
        }
    }
    if placement.maximized {
        if let Err(error) = window.maximize() {
            eprintln!("Could not maximize window: {error}");
        }
    }
    Ok(())
}

pub fn on_event(app: &AppHandle, event: RunEvent) {
    let Some(state) = app.try_state::<WindowState>() else {
        return;
    };
    match event {
        RunEvent::WindowEvent {
            event:
                WindowEvent::Moved(_) | WindowEvent::Resized(_) | WindowEvent::CloseRequested { .. },
            label,
            ..
        } if label == "main" => state.capture(app),
        RunEvent::ExitRequested { .. } => state.capture(app),
        RunEvent::Exit => {
            if let Err(error) = state.save() {
                eprintln!("Could not save window settings: {error}");
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MINIMUM: Size = Size::new(360.0, 340.0);

    fn screen(x: i32, scale: f64) -> Screen {
        Screen {
            area: PhysicalRect {
                position: Position::new(x, 40),
                size: (1920, 1040).into(),
            },
            scale,
        }
    }

    fn saved(x: i32, y: i32) -> Placement {
        Placement {
            position: Some(Position::new(x, y)),
            size: Size::new(800.0, 480.0),
            maximized: false,
        }
    }

    #[test]
    fn keeps_a_visible_window_on_a_secondary_monitor() {
        let mut placement = saved(-1800, 100);
        placement.restore(&[screen(0, 1.0), screen(-1920, 2.0)], MINIMUM, true);
        assert_eq!(placement, saved(-1800, 100));
    }

    #[test]
    fn a_higher_scale_neighbor_does_not_displace_a_fully_visible_window() {
        let mut placement = saved(1100, 60);
        placement.restore(&[screen(0, 1.0), screen(1920, 2.0)], MINIMUM, true);
        assert_eq!(placement, saved(1100, 60));
    }

    #[test]
    fn moves_controls_clear_of_the_top_panel_and_right_edge_at_double_scale() {
        let mut placement = saved(410, 10);
        placement.restore(&[screen(0, 2.0)], MINIMUM, true);
        assert_eq!(placement, saved(320, 40));
    }

    #[test]
    fn centers_on_the_primary_after_a_monitor_is_removed() {
        let mut placement = saved(-2000, 150);
        placement.restore(&[screen(0, 1.0)], MINIMUM, true);
        assert_eq!(placement, saved(560, 320));
    }

    #[test]
    fn fits_oversized_restore_bounds_even_when_maximized() {
        let mut placement = saved(200, -400);
        placement.size = Size::new(4000.0, 3000.0);
        placement.maximized = true;
        placement.restore(&[screen(0, 2.0)], MINIMUM, true);
        assert_eq!(placement.position, Some(Position::new(0, 40)));
        assert_eq!(placement.size, Size::new(960.0, 520.0));
        assert!(placement.maximized);
    }

    #[test]
    fn wayland_fits_any_monitor_and_keeps_the_previous_x11_position() {
        let mut placement = saved(-1900, 90);
        placement.size = Size::new(1300.0, 720.0);
        placement.restore(&[screen(0, 1.0), screen(-1920, 2.0)], MINIMUM, false);
        assert_eq!(placement.position, saved(-1900, 90).position);
        assert_eq!(placement.size, Size::new(960.0, 520.0));
    }

    #[test]
    fn persists_normal_bounds_and_maximization_without_replacing_invalid_json() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("window.json");
        let mut placement = saved(-1200, 200);
        placement.maximized = true;
        WindowState::load(path.clone(), placement, true)
            .unwrap()
            .save()
            .unwrap();
        let reopened = WindowState::load(path.clone(), saved(0, 0), true).unwrap();
        assert_eq!(*reopened.placement.lock().unwrap(), placement);
        std::fs::write(&path, "{").unwrap();
        reopened.placement.lock().unwrap().maximized = false;
        assert!(reopened.save().is_err());
        assert!(WindowState::load(path.clone(), placement, true).is_err());
        assert_eq!(std::fs::read_to_string(path).unwrap(), "{");
    }
}
