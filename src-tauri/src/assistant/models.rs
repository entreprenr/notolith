use super::Session;
use crate::Result;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Serialize)]
pub struct Model {
    id: String,
    name: String,
    default: bool,
    efforts: Vec<String>,
    fallback: String,
}

#[derive(Default, Deserialize)]
pub struct Selection {
    pub(super) model: String,
    #[serde(default)]
    effort: String,
}

fn visible_model(entry: &Value) -> Option<Model> {
    if entry["hidden"] != false {
        return None;
    }
    let id = entry["model"].as_str()?;
    let efforts: Vec<_> = entry["supportedReasoningEfforts"]
        .as_array()?
        .iter()
        .filter_map(|option| option["reasoningEffort"].as_str().map(String::from))
        .collect();
    let fallback = [
        "low",
        entry["defaultReasoningEffort"].as_str().unwrap_or_default(),
    ]
    .into_iter()
    .find(|candidate| efforts.iter().any(|level| level == candidate))
    .unwrap_or_default()
    .to_owned();
    Some(Model {
        id: id.into(),
        name: entry["displayName"].as_str().unwrap_or(id).into(),
        default: entry["isDefault"] == true,
        efforts,
        fallback,
    })
}

pub fn list(session: &mut Session) -> Result<Vec<Model>> {
    let mut cursor = Value::Null;
    let mut models = Vec::new();
    loop {
        let page = session.call("model/list", json!({"includeHidden":false,"cursor":cursor}))?;
        let entries = page["data"].as_array().ok_or("Could not load models")?;
        models.extend(entries.iter().filter_map(visible_model));
        if !page["nextCursor"].is_string() {
            break;
        }
        cursor = page["nextCursor"].clone();
    }
    if models.is_empty() {
        return Err("Could not load models".into());
    }
    Ok(models)
}

impl Selection {
    pub(super) fn apply(&self, session: &mut Session, options: &mut Value) -> Result<()> {
        match list(session) {
            Ok(models) => self.resolve(&models, options),
            Err(error) if !self.model.is_empty() || !self.effort.is_empty() => return Err(error),
            Err(_) => {}
        }
        Ok(())
    }

    fn resolve(&self, models: &[Model], options: &mut Value) {
        let selected = models.iter().find(|model| model.id == self.model);
        if let Some(model) = selected {
            options["model"] = json!(model.id);
        }
        let Some(model) = selected.or_else(|| models.iter().find(|model| model.default)) else {
            return;
        };
        let effort = if (selected.is_some() || self.model.is_empty())
            && model.efforts.contains(&self.effort)
        {
            &self.effort
        } else {
            &model.fallback
        };
        if effort.is_empty() {
            options["config"]
                .as_object_mut()
                .unwrap()
                .remove("model_reasoning_effort");
        } else {
            options["config"]["model_reasoning_effort"] = json!(effort);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalog_filters_hidden_models_and_rechecks_choices() {
        let mut entry = json!({"model":"main","isDefault":true,"hidden":false,"defaultReasoningEffort":"high",
            "supportedReasoningEfforts":[{"reasoningEffort":"low"},{"reasoningEffort":"high"}]});
        let main = visible_model(&entry).unwrap();
        entry["hidden"] = json!(true);
        assert!(visible_model(&entry).is_none());
        let other = visible_model(
            &json!({"model":"other","hidden":false,"defaultReasoningEffort":"medium",
            "supportedReasoningEfforts":[{"reasoningEffort":"medium"},{"reasoningEffort":"high"}]}),
        )
        .unwrap();
        let models = [main, other];
        for (model, effort, expected_model, expected_effort) in [
            ("", "", None, "low"),
            ("", "high", None, "high"),
            ("removed", "high", None, "low"),
            ("other", "high", Some("other"), "high"),
            ("other", "low", Some("other"), "medium"),
        ] {
            let mut options = super::super::thread_options(false);
            Selection {
                model: model.into(),
                effort: effort.into(),
            }
            .resolve(&models, &mut options);
            assert_eq!(options["model"], json!(expected_model));
            assert_eq!(options["config"]["model_reasoning_effort"], expected_effort);
        }
    }
}
