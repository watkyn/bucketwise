require "test_helper"

class EventsControllerTest < ActionDispatch::IntegrationTest
  setup do
    sign_in :john
  end

  test "show should 404 when user without permissions requests page" do
    get event_path(events(:tim_checking_starting_balance)), as: :turbo_stream

    assert_response :not_found
  end

  test "edit should 404 when user without permissions requests page" do
    get edit_event_path(events(:tim_checking_starting_balance))

    assert_response :not_found
  end

  test "create should 404 when user without permissions requests page" do
    assert_no_difference -> { Event.count } do
      post subscription_events_path(subscriptions(:tim)),
        params: { event: simple_event(:tim_checking, :tim_checking_general) },
        as: :turbo_stream
      assert_response :not_found
    end
  end

  test "update should 404 when user without permissions requests page" do
    put event_path(events(:tim_checking_starting_balance)), as: :turbo_stream

    assert_response :not_found
  end

  test "destroy should 404 when user without permissions requests page" do
    assert_no_difference -> { Event.count } do
      delete event_path(events(:tim_checking_starting_balance)), as: :turbo_stream
      assert_response :not_found
    end
  end

  test "show via turbo_stream should load subscription and event and render the expand stream" do
    event = events(:john_lunch)

    get event_path(event), as: :turbo_stream

    # Getting a 200 here (instead of the before_action's 404) is what proves the
    # subscription was resolved for the signed-in user: an event belonging to
    # another user's subscription never reaches this action.
    assert_response :ok
    assert_includes @response.body, %(<turbo-stream action="after" target="event_#{event.id}">),
      "expected the show template to expand the event's row"
    assert_includes @response.body, %(id="zoomed_event_#{event.id}"),
      "expected the expanded detail row for the requested event"
    assert_includes @response.body, %(<a href="#{account_path(accounts(:john_checking))}">Checking</a>),
      "expected the event's line items to render with their account links"
  end

  test "show via turbo_stream should render tag links as real links, not escaped HTML" do
    get event_path(events(:john_lunch)), as: :turbo_stream
    assert_response :ok

    assert_includes @response.body,
      %(<a href="#{tag_path(tags(:john_lunch))}">lunch</a>),
      "expected a real tag link in the expanded event"
    assert_includes @response.body,
      %(<a href="#{tag_path(tags(:john_tip))}">tip</a>),
      "expected a real tag link in the expanded event"
    refute_includes @response.body, "&lt;a href=",
      "expected real <a> elements in the expanded event, found escaped HTML instead"
  end

  test "show via turbo_stream should insert expanded row after event row" do
    event = events(:john_lunch)

    get event_path(event), as: :turbo_stream
    assert_response :ok

    assert_includes @response.body,
      %(<turbo-stream action="after" target="event_#{event.id}">),
      "expected expand stream to insert after the event row (replace on zoomed_event_* targets a row that does not exist yet, so the info button does nothing)"
    assert_includes @response.body, %(id="zoomed_event_#{event.id}"),
      "expected expanded detail row in the stream"
    refute_includes @response.body, "<script>",
      "Turbo strips <script> tags, so class toggling must live in event-row#expand, not inline JS"
  end

  test "edit should load subscription and event and render page" do
    event = events(:john_lunch)

    get edit_event_path(event)

    assert_response :ok
    assert_select "form#event_form[action=?]", event_path(event)
    assert_select "input[name=?]", "event[actor_name]"
    assert_select "div.transaction[data-events-form-return-to-value=?]",
      subscription_path(subscriptions(:john))
  end

  test "edit should carry return_to through the form action" do
    event = events(:john_lunch)
    account = accounts(:john_checking)

    get edit_event_path(event, return_to: account_path(account))

    assert_response :ok
    assert_select "div.transaction[data-events-form-return-to-value=?]", account_path(account)
    assert_select "form#event_form[action=?]", event_path(event, return_to: account_path(account))
  end

  test "edit should ignore external return_to" do
    event = events(:john_lunch)

    get edit_event_path(event, return_to: "https://example.com/phish")

    assert_response :ok
    assert_select "div.transaction[data-events-form-return-to-value=?]", subscription_path(subscriptions(:john))
    assert_select "form#event_form[action=?]", event_path(event)
  end

  test "payee suggestions use the last save time and break ties alphabetically" do
    subscription = subscriptions(:john)
    tied_time = 2.days.ago
    %w[Zebra Bravo alpha].each do |name|
      subscription.actors.create!(name: name, sort_name: Actor.normalize_name(name), updated_at: tied_time)
    end
    subscriptions(:tim).actors.create!(name: "Other payee", sort_name: "OTHER PAYEE")

    data = simple_event(:john_checking, :john_checking_household)
    data[:actor_name] = "zebra"
    data[:occurred_on] = 1.year.ago.to_date.to_s
    post subscription_events_path(subscription), params: { event: data }, as: :turbo_stream
    assert_response :ok
    assert_operator subscription.actors.find_by!(name: "Zebra").updated_at, :>, tied_time

    get new_subscription_event_path(subscription)
    assert_response :ok
    completer = css_select("input[name='event[actor_name]']").first.parent
    suggestions = JSON.parse(completer["data-autocomplete-items-value"])
    assert_equal %w[Zebra alpha Bravo], suggestions & %w[Zebra alpha Bravo]
    refute_includes suggestions, "Other payee"
  end

  test "only the payee autocomplete opts out of browser history and hover highlighting" do
    get new_subscription_event_path(subscriptions(:john))
    assert_response :ok
    assert_select "input[name='event[actor_name]'][autocomplete='off']"
    assert_select "[data-autocomplete-keyboard-highlight-only-value='true']", count: 1 do
      assert_select "input[name='event[actor_name]'][data-autocomplete-target='input']"
    end
    assert_select "[data-autocomplete-prefix-match-value='true']", count: 1 do
      assert_select "input[name='event[actor_name]'][data-autocomplete-target='input']"
    end
    doc = Nokogiri::HTML(@response.body)
    tags_input = doc.at_css("input[name='event[tags][list]']")
    assert tags_input
    assert_empty tags_input.ancestors("[data-autocomplete-prefix-match-value]"),
      "expected prefix matching to stay scoped to the payee field"
  end

  test "create via turbo_stream should load subscription and create event and render the create template" do
    assert_difference -> { subscriptions(:john).events.count }, 1 do
      post subscription_events_path(subscriptions(:john)),
        params: { event: simple_event(:john_checking, :john_checking_household) },
        as: :turbo_stream
      assert_response :ok
    end

    created = Event.last
    assert_equal "Somebody", created.actor_name
    assert_equal subscriptions(:john), created.subscription
    assert_includes @response.body, %(<turbo-stream action="replace" target="accounts_summary">),
      "expected the create template to refresh the accounts summary"
  end

  test "create via turbo_stream should reuse an existing bucket regardless of name capitalization" do
    data = simple_event(:john_checking, :john_checking_dining)
    data[:line_items][0][:bucket_id] = "n:dINING"

    assert_no_difference -> { accounts(:john_checking).buckets.count } do
      assert_difference -> { subscriptions(:john).events.count }, 1 do
        post subscription_events_path(subscriptions(:john)),
          params: { event: data },
          as: :turbo_stream

        assert_response :ok
      end
    end

    assert_equal buckets(:john_checking_dining), Event.order(:id).last.line_items.first.bucket
  end

  test "create via API should save an optional description on a bucket reallocation" do
    event_data = {
      occurred_on: Date.current.to_s,
      actor_name: "Bucket reallocation",
      memo: "Cover the car repair from savings",
      line_items: [
        { account_id: accounts(:john_checking).id, bucket_id: buckets(:john_checking_general).id,
          amount: -1_000, role: "primary" },
        { account_id: accounts(:john_checking).id, bucket_id: buckets(:john_checking_dining).id,
          amount: 1_000, role: "reallocate_from" }
      ]
    }

    assert_difference -> { subscriptions(:john).events.count }, 1 do
      post subscription_events_path(subscriptions(:john), format: :json), params: { event: event_data }
      assert_response :created
    end

    assert_equal "Cover the car repair from savings", Event.order(:id).last.memo
  end

  test "create via turbo_stream should create a bucket selected by its temporary name" do
    data = simple_event(:john_checking, :john_checking_dining)
    data[:line_items][0][:bucket_id] = "n:Utilities"

    assert_difference -> { accounts(:john_checking).buckets.count }, 1 do
      post subscription_events_path(subscriptions(:john)),
        params: { event: data },
        as: :turbo_stream

      assert_response :ok
    end

    bucket = accounts(:john_checking).buckets.find_by!(name: "Utilities")
    assert_equal users(:john), bucket.author
    assert_equal bucket, Event.order(:id).last.line_items.first.bucket
  end

  test "create via turbo_stream should refresh lists without replacing the form" do
    assert_difference -> { subscriptions(:john).events.count }, 1 do
      post subscription_events_path(subscriptions(:john)),
        params: { event: simple_event(:john_checking, :john_checking_household) },
        as: :turbo_stream
      assert_response :ok
    end

    assert_includes @response.body, %(target="accounts_summary"), "expected accounts_summary stream"
    refute_includes @response.body, %(target="new_event"),
      "must not replace #new_event (the form lives there)"
  end

  test "create via turbo_stream with validation errors should return 422 JSON, not the success template" do
    data = simple_event(:john_checking, :john_checking_dining)
    data[:actor_name] = ""

    assert_no_difference -> { Event.count } do
      post subscription_events_path(subscriptions(:john)), params: { event: data }, as: :turbo_stream
      assert_response :unprocessable_entity
    end

    refute_includes @response.body, "accounts_summary", "error must not render success streams"
    assert JSON.parse(@response.body).key?("actor_name")
  end

  test "update via turbo_stream should load subscription and event, update event and redirect back to caller" do
    event = events(:john_checking_starting_balance)

    put event_path(event), params: {
      event: { occurred_on: event.occurred_on.to_s, actor_name: "Updated: #{event.actor_name}" }
    }, as: :turbo_stream

    assert_redirected_to subscription_url(subscriptions(:john))
    assert event.reload.actor_name.start_with?("Updated: ")
  end

  test "update via turbo_stream should redirect to return_to when given" do
    event = events(:john_checking_starting_balance)
    account = accounts(:john_checking)

    put event_path(event, return_to: account_path(account)), params: {
      event: { occurred_on: event.occurred_on.to_s, actor_name: "Updated: #{event.actor_name}" }
    }, as: :turbo_stream

    assert_redirected_to account_path(account)
  end

  test "update via turbo_stream should ignore external return_to" do
    event = events(:john_checking_starting_balance)

    put event_path(event, return_to: "https://example.com/phish"), params: {
      event: { occurred_on: event.occurred_on.to_s, actor_name: "Updated: #{event.actor_name}" }
    }, as: :turbo_stream

    assert_redirected_to subscription_url(subscriptions(:john))
  end

  test "destroy via turbo_stream should load subscription and event, destroy event and render streams" do
    event = events(:john_lunch)

    assert_difference -> { subscriptions(:john).events.count }, -1 do
      delete event_path(event), as: :turbo_stream
      assert_response :ok
    end

    assert_not Event.exists?(event.id)
    assert_includes @response.body, %(<turbo-stream action="remove" target="event_#{event.id}">),
      "expected the destroy template to remove the event's row"
    assert_includes @response.body, %(<a href="#{account_path(accounts(:john_checking))}">Checking</a>),
      "expected the refreshed accounts summary to render this subscription's accounts"
  end

  test "destroy from subscription page should remove row and refresh accounts summary" do
    event = events(:john_lunch)

    delete event_path(event), params: { from: "subscriptions" }, as: :turbo_stream

    assert_response :ok
    assert_not Event.exists?(event.id)

    assert_includes @response.body, %(<turbo-stream action="remove" target="event_#{event.id}">)
    assert_includes @response.body, %(<turbo-stream action="replace" target="accounts_summary">)
  end

  test "destroy from account page should remove row and refresh balance" do
    event = events(:john_lunch)
    account = accounts(:john_checking)

    delete event_path(event), params: { from: "accounts/#{account.id}" }, as: :turbo_stream

    assert_response :ok
    assert_not Event.exists?(event.id)

    assert_includes @response.body, %(<turbo-stream action="remove" target="event_#{event.id}">)
    assert_includes @response.body, %(<turbo-stream action="replace" target="balance">),
      "expected a balance refresh when deleting from an account page"
  end

  test "destroy from bucket page should remove row and refresh balance" do
    event = events(:john_lunch)
    bucket = buckets(:john_checking_dining)

    delete event_path(event), params: { from: "buckets/#{bucket.id}" }, as: :turbo_stream

    assert_response :ok
    assert_not Event.exists?(event.id)

    assert_includes @response.body, %(<turbo-stream action="remove" target="event_#{event.id}">)
    assert_includes @response.body, %(<turbo-stream action="replace" target="balance">),
      "expected a balance refresh when deleting from a bucket page"
  end

  test "destroy from tag page should remove row and refresh balance" do
    event = events(:john_lunch)
    tag = tags(:john_lunch)

    delete event_path(event), params: { from: "tags/#{tag.id}" }, as: :turbo_stream

    assert_response :ok
    assert_not Event.exists?(event.id)

    assert_includes @response.body, %(<turbo-stream action="remove" target="event_#{event.id}">)
    assert_includes @response.body, %(<turbo-stream action="replace" target="balance">),
      "expected a balance refresh when deleting from a tag page"
  end

  test "new should 404 when user without permission requests page" do
    get new_subscription_event_path(subscriptions(:tim))

    assert_response :not_found
  end

  test "new should 404 when user requests from bucket without access" do
    get new_subscription_event_path(subscriptions(:john)),
      params: { role: :reallocation, from: buckets(:tim_checking_general).id }

    assert_response :not_found
  end

  test "new should 404 when user requests to bucket without access" do
    get new_subscription_event_path(subscriptions(:john)),
      params: { role: :reallocation, to: buckets(:tim_checking_general).id }

    assert_response :not_found
  end

  test "new 'from reallocation' should render correct edit form" do
    get new_subscription_event_path(subscriptions(:john)),
      params: { role: :reallocation, from: buckets(:john_checking_general).id }

    assert_response :ok
    assert_select "form#event_form[action=?]",
      subscription_events_path(subscriptions(:john), source: "new")
    assert_select "#reallocate_from"
    assert_select "#reallocate_to", false
    assert_select "#memo_link a[data-action='click->events-form#revealMemo']"
    assert_select "#memo.hidden textarea[name='event[memo]']"
    assert_select "#memo_link a", text: /I'd like to add a description for this transaction/
    assert_operator @response.body.index('id="memo_link"'), :<, @response.body.index('id="tags_collapsed"')
  end

  test "edit reallocation should show its saved description" do
    event = events(:john_reallocate_from)
    event.update!(memo: "Move money for the annual bill")

    get edit_event_path(event)

    assert_response :ok
    assert_select "#memo textarea[name='event[memo]']", text: "Move money for the annual bill"
    assert_select "#memo_link.hidden"
  end

  test "edit should expose plain default actor and date values without extra JSON quotes" do
    event = events(:john_reallocate_from)

    get edit_event_path(event)

    assert_response :ok
    assert_includes @response.body,
      'data-events-form-default-actor-value="Bucket reallocation"',
      "editing a reallocation must not wrap the default actor in extra double quotes"
    assert_includes @response.body,
      %(data-events-form-default-date-value="#{event.occurred_on.strftime("%Y-%m-%d")}"),
      "editing must not wrap the default date in extra double quotes"
    refute_includes @response.body, 'data-events-form-default-actor-value="&quot;'
    refute_includes @response.body, 'data-events-form-default-date-value="&quot;'
  end

  test "new 'to reallocation' should render correct edit form" do
    get new_subscription_event_path(subscriptions(:john)),
      params: { role: :reallocation, to: buckets(:john_checking_general).id }

    assert_response :ok
    assert_select "form#event_form[action=?]",
      subscription_events_path(subscriptions(:john), source: "new")
    assert_select "#reallocate_to"
    assert_select "#reallocate_from", false
    assert_select "#memo_link a", text: /I'd like to add a description for this transaction/
    assert_operator @response.body.index('id="memo_link"'), :<, @response.body.index('id="tags_collapsed"')
  end

  test "new event templates render reallocation inputs as real elements, not escaped HTML" do
    get new_subscription_event_path(subscriptions(:john))

    assert_response :ok
    doc = Nokogiri::HTML(@response.body)
    %w[reallocate_from reallocate_to].each do |section|
      template = doc.xpath("//div[@id='template.#{section}']").first
      assert template, "expected a template.#{section} JS template"
      assert template.at_css("input[type='text']"),
        "expected a real amount input in the #{section} template"
      assert template.at_css("select"),
        "expected a real bucket select in the #{section} template"
    end
    refute_includes @response.body, "&lt;input",
      "expected real <input> elements in the JS templates, found escaped HTML instead"
  end

  # == API tests ========================================================================

  test "index HTML without a container should redirect to the user's root subscription" do
    sign_in :tim

    get events_path
    assert_redirected_to subscription_url(subscriptions(:tim))
  end

  test "index JSON without a container should return an explicit 400" do
    get events_path(format: :json)

    assert_response :bad_request
    assert @response.parsed_body["error"]
  end

  test "index via API should authenticate correctly via HTTP basic authentication" do
    sign_out

    get subscription_events_path(subscriptions(:john), format: :json),
      headers: basic_auth_headers(:john)
    assert_response :success
  end

  test "index via API should return first page of recent events for subscription" do
    get subscription_events_path(subscriptions(:john), format: :json)

    assert_response :success
    assert @response.parsed_body.any?
  end

  test "index via API should return first page of events for specified account" do
    get account_events_path(accounts(:john_checking), format: :json)

    assert_response :success
    assert @response.parsed_body.any?
  end

  test "index via API should return first page of events for specified bucket" do
    get bucket_events_path(buckets(:john_checking_dining), format: :json)

    assert_response :success
    assert @response.parsed_body.any?
  end

  test "index via API should return first page of events for specified tag" do
    get tag_events_path(tags(:john_lunch), format: :json)

    assert_response :success
    assert @response.parsed_body.any?
  end

  test "index via API with page and limit should return given page of events" do
    get bucket_events_path(buckets(:john_checking_dining), format: :json, page: 1, size: 2)

    assert_response :success
    json = @response.parsed_body
    assert_equal [events(:john_lunch_again).id, events(:john_lunch).id],
      json.map { |event| event["id"] }
  end

  test "index via API with include should return events with line items" do
    get bucket_events_path(buckets(:john_checking_dining), format: :json, include: "line_items")

    assert_response :success
    json = @response.parsed_body
    assert json.all? { |event| event["line_items"] }
  end

  test "index via API with include should return events with tagged items" do
    get bucket_events_path(buckets(:john_checking_dining), format: :json, include: "tagged_items")

    assert_response :success
    json = @response.parsed_body
    assert json.all? { |event| event["tagged_items"] }
  end

  test "show via API should return requested event record" do
    get event_path(events(:john_lunch), format: :json)

    assert_response :success
    json = @response.parsed_body
    assert_equal events(:john_lunch).id, json["id"]
  end

  test "new via API for reallocation should return template for reallocation" do
    get new_subscription_event_path(subscriptions(:john), format: :json, role: "reallocation")

    assert_response :success
    json = @response.parsed_body
    assert_equal ["primary", "reallocate_from | reallocate_to"],
      json["line_items"].map { |i| i["role"] }.sort
  end

  test "new via API for expense should return template for expense" do
    get new_subscription_event_path(subscriptions(:john), format: :json, role: "expense")

    assert_response :success
    json = @response.parsed_body
    assert_equal ["aside", "credit_options", "payment_source"],
      json["line_items"].map { |i| i["role"] }.sort
  end

  test "new via API for deposit should return template for deposit" do
    get new_subscription_event_path(subscriptions(:john), format: :json, role: "deposit")

    assert_response :success
    json = @response.parsed_body
    assert_equal ["deposit"], json["line_items"].map { |i| i["role"] }.sort
  end

  test "new via API for transfer should return template for transfer" do
    get new_subscription_event_path(subscriptions(:john), format: :json, role: "transfer")

    assert_response :success
    json = @response.parsed_body
    assert_equal ["transfer_from", "transfer_to"], json["line_items"].map { |i| i["role"] }.sort
  end

  test "create via API with validation errors should return 422 with errors" do
    data = simple_event(:john_checking, :john_checking_dining)
    data[:actor_name] = ""

    assert_no_difference -> { Event.count } do
      post subscription_events_path(subscriptions(:john), format: :json), params: { event: data }
      assert_response :unprocessable_entity
    end

    assert @response.parsed_body.key?("actor_name")
  end

  test "create via API with multi-account repayment should return 201 and zero-net repayment accounts" do
    data = simple_event(:john_mastercard, :john_mastercard_general)
    data[:line_items] = [
      { account_id: accounts(:john_mastercard).id.to_s,
        bucket_id: buckets(:john_mastercard_general).id.to_s,
        amount: "-10000", role: "payment_source" },
      { account_id: accounts(:john_checking).id.to_s,
        bucket_id: buckets(:john_checking_dining).id.to_s,
        amount: "-6000", role: "credit_options" },
      { account_id: accounts(:john_savings).id.to_s,
        bucket_id: buckets(:john_savings_general).id.to_s,
        amount: "-4000", role: "credit_options" },
      { account_id: accounts(:john_checking).id.to_s,
        bucket_id: buckets(:john_checking_aside).id.to_s,
        amount: "6000", role: "aside" },
      { account_id: accounts(:john_savings).id.to_s,
        bucket_id: "r:aside",
        amount: "4000", role: "aside" }
    ]

    assert_difference -> { Event.count }, 1 do
      post subscription_events_path(subscriptions(:john), format: :json),
        params: { event: data }
      assert_response :created
    end

    event = Event.find(@response.parsed_body["id"])
    assert_equal [["Checking", 0], ["Mastercard", -10000], ["Savings", 0]],
      event.account_items.map { |i| [i.account.name, i.amount] }.sort
  end

  test "create via API should return 201 and new event record" do
    assert_difference -> { Event.count }, 1 do
      post subscription_events_path(subscriptions(:john), format: :json),
        params: { event: simple_event(:john_checking, :john_checking_dining) }
      assert_response :created
    end

    json = @response.parsed_body
    assert json.key?("id")
    assert @response.headers["Location"]
  end

  test "update via API with validation errors should return 422 with errors" do
    event = events(:john_checking_starting_balance)

    put event_path(event, format: :json),
      params: { event: { occurred_on: event.occurred_on.to_s, actor_name: "" } }

    assert_response :unprocessable_entity
    assert @response.parsed_body.key?("actor_name")
  end

  test "update via API should return 200 and updated event record" do
    event = events(:john_checking_starting_balance)

    put event_path(event, format: :json),
      params: { event: { occurred_on: event.occurred_on.to_s, actor_name: "Updated!" } }

    assert_response :success
    json = @response.parsed_body
    assert json.key?("id")
    assert_equal "Updated!", event.reload.actor_name
  end

  test "update via API should change a reallocation description" do
    event = events(:john_reallocate_from)

    put event_path(event, format: :json), params: {
      event: { memo: "Set aside for the annual bill" }
    }

    assert_response :success
    assert_equal "Set aside for the annual bill", event.reload.memo
  end

  test "destroy via API should destroy record and return 200" do
    assert_difference -> { Event.count }, -1 do
      delete event_path(events(:john_lunch), format: :json)
      assert_response :success
    end
  end

  private
    def simple_event(account, bucket)
      {
        occurred_on: Date.current.to_s,
        actor_name: "Somebody",
        line_items: [
          {
            account_id: accounts(account).id.to_s,
            bucket_id: buckets(bucket).id.to_s,
            amount: "-2000",
            role: "payment_source"
          }
        ],
        tagged_items: []
      }
    end
end
