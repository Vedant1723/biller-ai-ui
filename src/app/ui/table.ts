import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, ElementRef, inject, input, linkedSignal, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { Asked, Change, Edit, Explained, Filled, Idea, Row, Side } from '../core/models';
import { asks, asksInUrl, bare, grouped, holder, leaf, pieces, places, spoken } from '../core/text';
import { Work, Works } from '../core/works';
import { AnswerCard } from './answer';
import { OPERATORS, valueOf } from './asked';
import { FieldEditor } from './field';
import { GuardForm } from './guard';
import { Icon } from './icon';

/** One side as a list: every field that is sent, what is in it, and where it comes from. A click on a line changes it. */
@Component({
  selector: 'app-table',
  imports: [AnswerCard, FieldEditor, GuardForm, Icon, NgTemplateOutlet],
  host: { '[style.--to]': "sent() ? 'var(--theirs)' : 'var(--ours)'", '[style.--from]': "sent() ? 'var(--ours)' : 'var(--theirs)'" },
  template: `
    <form class="say-it" (submit)="$event.preventDefault(); tell(words.value)">
      <app-icon name="search" />
      <input #words type="text" autocomplete="off" spellcheck="false" aria-label="Find a field, ask about it, or say what to change" [placeholder]="still() ? 'Find a field, or ask: why is status FAILED?' : 'Find a field, ask why it is like that, or say what to change'" [value]="said()" (input)="said.set(words.value); question.set(undefined)" (keydown.escape)="clear()" />
      @if (said()) { @if (asking()) { <button class="btn">Ask</button> } @else if (!finding() && !still()) { <button class="btn">Change it</button> } <button type="button" class="ico s" aria-label="Clear" (click)="clear()"><app-icon name="close" /></button> }
    </form>
    @if (answer(); as a) { <app-answer [answer]="a" (fix)="fix($event)" (closed)="answer.set(undefined)" /> }
    @else if (!said()) { <div class="asks" role="group" aria-label="Ask about this template"><button (click)="tell('what does this template do?')">What does it do?</button><button (click)="tell('is anything wrong with it?')">Is anything wrong?</button><button (click)="tell('when does it stop?')">When does it stop?</button></div> }
    @if (question(); as q) {
      <div class="ask" role="alert"><p>{{ q.text }}</p>@for (o of q.options; track o) { <button class="btn mono" (click)="tell(q.sentence.replace('{}', o))">{{ spoken(o) }}</button> }</div>
    }
    @if (proposed().length > 1 && !finding()) {
      <div class="all"><span>{{ proposed().length }} fields to look at</span><button class="btn" (click)="takeAll()">Take the first suggestion for all</button></div>
    }
    @if (ideas().length && !finding() && !still()) {
      <section class="ideas" aria-label="Conditions that fit">
        <div class="head"><app-icon name="rule" /><b>{{ ideas().length === 1 ? 'A condition fits here' : ideas().length + ' conditions fit here' }}</b><span class="grow"></span>@if (ideas().length > 1) { <button class="btn" (click)="addAll()">Add all</button> }<button class="ico s" aria-label="Hide them" title="Hide them. They stay with each field" (click)="hidden.set(true)"><app-icon name="close" /></button></div>
        <ul>@for (i of ideas(); track i.id) { <li><p><span class="mono to">{{ i.targets.map(leaf).join(', ') }}</span> {{ i.title || i.text }}<small>{{ i.why }}</small></p><button class="btn" [attr.aria-label]="'Add the condition for ' + i.targets.map(leaf).join(' and ')" (click)="addIdea(i)">Add</button></li> }</ul>
      </section>
    }
    @if (address(); as url) {
      @if (retyping()) {
        <form class="url" (submit)="$event.preventDefault(); readdress(whole.value)" (keydown.escape)="$event.stopPropagation(); retyping.set(false)">
          <label>URL<textarea #whole id="whole-url" class="mono" rows="2" autocomplete="off" spellcheck="false" [value]="url" (keydown.enter)="$event.preventDefault(); readdress(whole.value)"></textarea></label>
          <p>Put a name in braces for what is different in every call, such as /customers/{{ '{' }}accountNumber{{ '}' }}.</p>
          <div class="ends"><button class="btn">Use it</button><button type="button" class="btn plain" (click)="retyping.set(false)">Cancel</button></div>
        </form>
      } @else {
        <div class="url"><button class="whole" title="Change the URL" [attr.aria-label]="'Change the URL ' + url" (click)="retype()"><b>{{ method() }}</b><span class="mono">@for (p of pieces(url); track $index) {@if (p.changes) {<i>{{ p.text }}</i>} @else {{{ p.text }}}}</span><app-icon name="edit" /></button><button class="ico s" aria-label="Add a parameter to the URL" title="Add a parameter to the URL" (click)="start('field', 'URL', urlAt())"><app-icon name="plus" /></button></div>
      }
    }
    @for (g of groups(); track g.name + $index; let at = $index) {
      @if (!g.name && at && groups()[at - 1].rows[0].where) { <h3 class="mono"><span class="said">In the message</span></h3> }
      @if (g.name && !(g.rows[0].where && address())) {
        <h3 class="mono"><span [class.said]="g.rows[0].where">{{ g.rows[0].where ? 'In the URL' : g.name }}</span>
          @if (listed(g.rows[0]); as l) {
            @if (l.each) {
              <small>one for each of {{ spoken(l.each) }}</small>
              @if (!still() && !finding() && !l.only?.code) { <button class="each" [attr.aria-expanded]="choosing() === l.target" title="Which of them are sent" (click)="narrow(l)">{{ l.only ? 'only where ' + chosen(l) : 'all of them' }}</button> } @else if (l.only) { <small [title]="l.only.code ?? ''">only {{ l.only.code ? 'some of them, chosen in the code' : 'where ' + chosen(l) }}</small> }
            }
            @else if (l.one && !still() && !finding() && inputs().length) { <select class="each" [attr.aria-label]="'How often ' + g.name + ' is sent'" title="It is sent once. It can also be sent for every item of a list" (change)="$any($event.target).value && apply({ target: l.target, each: $any($event.target).value })"><option value="">once</option>@for (n of inputs(); track n) { <option [value]="n">for each of {{ spoken(n) }}</option> }</select> }
          }
          @if (!still() && !finding() && lined() && !g.rows[0].where) { <button class="ico s" [attr.aria-label]="'Add a field to ' + g.name" [title]="plain(g.rows[0]) ? 'Add another one' : 'Add a field here'" (click)="into(g.rows, at)"><app-icon name="plus" /></button>@if (view().target_format === 'JSON') { <button class="ico s" [attr.aria-label]="'Remove ' + g.name + ' and everything in it'" title="Remove it with everything in it" (click)="drop(g.rows[0].target_field)"><app-icon name="trash" /></button> } }
        </h3>
        @if (listed(g.rows[0]); as l) {
          @if (choosing() === l.target) {
            <form class="new" (submit)="$event.preventDefault(); keep(l)" (keydown.escape)="$event.stopPropagation(); choosing.set('')">
              <label>Only where<select class="mono" id="only-field" (change)="only.set({ field: $any($event.target).value, operator: only().operator, value: sampleOf($any($event.target).value) })">@for (n of own(l); track n.name) { <option [value]="n.name" [selected]="n.name === only().field">{{ n.short }}{{ n.value ? '  =  ' + n.value.slice(0, 20) : '' }}</option> }</select></label>
              <label>Comparison<select (change)="only.set({ field: only().field, operator: $any($event.target).value, value: only().value })">@for (o of operators; track o[0]) { <option [value]="o[0]" [selected]="o[0] === only().operator">{{ o[1] }}</option> }</select></label>
              @if (!only().operator.includes('exists')) { <label>Value<input class="mono" autocomplete="off" spellcheck="false" [placeholder]="only().operator.includes('in') ? 'A, B' : 'value'" [value]="only().value" (input)="only.set({ field: only().field, operator: only().operator, value: $any($event.target).value })" /></label> }
              <div class="ends"><button class="btn" [disabled]="!only().field || (!only().operator.includes('exists') && !only().value.trim())">Send only these</button>@if (l.only) { <button type="button" class="btn plain" (click)="keep(l, true)">Send all of them</button> }<button type="button" class="btn plain" (click)="choosing.set('')">Cancel</button></div>
            </form>
          }
        }
      }
      <ul>
        @for (r of g.rows; track r.target_field) {
          <li [class.check]="r.check" [class.open]="editing() === r.target_field" [class.shut]="!r.line && r.kind === 'code'">
            <button class="line" [attr.aria-expanded]="editing() === r.target_field" [attr.title]="tip(r)" (click)="still() && !r.where ? why(r) : open(r, at)">
              <span class="name mono">{{ leaf(r.target_field) }}</span>
              <span class="value mono" [class.none]="!r.value || r.kind === 'empty'">@if (r.kind === 'empty') { nothing in it yet } @else {@if (r.same && !r.check) { <app-icon name="check"aria-label="Same as in the sample" /> }{{ r.value || (r.value === '' || r.value === null ? 'empty' : r.value) }}}</span>
              <span class="source">
                @switch (r.kind) {
                  @case ('field') { <span class="mono from" [class.lost]="r.missing">{{ spoken(r.source_field) }}</span>@if (r.format_label) { &ngsp;<small>{{ r.format_label }}</small> }@if (r.absent) { &ngsp;<small>{{ r.absent }} when it is missing</small> }@if (r.missing) { &ngsp;<small class="lost">not in the sample</small> } }
                  @case ('fixed') { <span class="quiet">{{ r.check ? 'Not decided yet' : r.source_field.length > 1 ? 'Always the same' : 'Left empty' }}</span> }
                  @case ('now') { <span class="quiet">The time it is sent</span> }
                  @case ('text') { <span class="mono from">{{ r.source_field.slice(6) }}</span> }
                  @case ('rule') { <span class="rule"><app-icon name="rule" />{{ r.rule_text }}@if (r.added) { &ngsp;<small [title]="r.reason">from the document</small> }</span> }
                  @case ('empty') { <span class="into"><app-icon name="plus" />{{ r.source_field === '=[]' ? 'Add what each item has' : 'Add a field' }}</span> }
                  @default { <span class="quiet">Worked out in the code</span>@if (r.reads?.length) { &ngsp;<small class="mono">{{ reads(r) }}</small> } }
                }
              </span>
            </button>
            @if ((!still() || r.where) && conditional(r) && editing() !== r.target_field) { <button class="ico s if" [attr.aria-label]="'Add a condition to ' + leaf(r.target_field)" title="Make it depend on a condition" (click)="when(r)"><app-icon name="rule" /></button> }
            @if (r.check) {
              <div class="look">
                <span>{{ r.reason }}</span>
                @if (r.kind === 'field') { <button class="chip" (click)="apply({ target: r.target_field, source: r.source_field })"><app-icon name="check" />Keep it</button> }
                @if (r.kind === 'rule') { <button class="chip" (click)="apply({ target: r.target_field, rule: r.rule })"><app-icon name="check" />Keep it</button> }
                @if (r.ask) { <button class="chip" [title]="r.ask.startsWith('addProps') ? 'It is passed to the template with every call, and does not stand in it' : 'It becomes one more field of our own request, for what only the customer knows'" (click)="apply({ target: r.target_field, ask: r.ask })"><app-icon name="plus" />{{ r.ask.startsWith('addProps') ? 'Pass it as' : 'Ask for it as' }} <span class="mono from">{{ r.ask }}</span></button> }
                @for (s of others(r); track s.name) { <button class="chip mono from" [title]="s.name" (click)="apply({ target: r.target_field, source: s.name })">{{ spoken(s.name) }}@if (s.value) { <i>{{ s.value }}</i> }</button> }
                @if (r.kind === 'fixed') { <button class="chip" (click)="apply({ target: r.target_field, source: r.source_field || '=' })">{{ r.source_field.length > 1 ? 'Always “' + r.source_field.slice(1) + '”' : 'Leave it empty' }}</button> }
              </div>
            }
            @if (editing() === r.target_field) { <app-field [row]="r" [view]="desked().view" [begin]="begin()" (done)="finish($event)" /> }
          </li>
        }
      </ul>
      @if (adding() && under() === at) { <ng-container [ngTemplateOutlet]="fresh" /> }
    } @empty { <p class="nothing">{{ said().trim() ? 'No field is called like this.' : sent() ? 'It sends no message' + (address() ? ', and nothing in its URL changes.' : '.') : 'It returns nothing.' }}</p> }
    @if (bareCall() && !finding() && view().rows.length) { <p class="nothing">It sends no message. Everything that it asks is in the URL.</p> }
    @if (view().not_sent.length && !finding()) {
      <div class="left"><span>In the sample, but not sent:</span>@for (f of view().not_sent.slice(0, 12); track f) { <button class="chip mono to" [title]="'Add ' + f" (click)="add(f)"><app-icon name="plus" />{{ spoken(f) }}</button> }</div>
    }
    <ng-template #fresh>
      @if (adding(); as what) {
        <form class="new" (submit)="$event.preventDefault(); make()" (keydown.escape)="$event.stopPropagation(); adding.set(null)">
          <label>{{ what === 'field' ? 'Name' : what === 'group' ? 'Name of the group' : 'Name of the list' }}<input id="new-name" class="mono" autocomplete="off" spellcheck="false" [placeholder]="what === 'field' ? 'newField' : what === 'group' ? 'customer' : 'items'" [value]="named()" (input)="named.set($any($event.target).value)" /></label>
          @if (what !== 'field') { <label>{{ what === 'group' ? 'Its first field' : 'What each item has' }}<input id="new-inner" class="mono" autocomplete="off" spellcheck="false" [placeholder]="what === 'group' ? 'name' : 'code'" [value]="inner()" (input)="inner.set($any($event.target).value)" /></label> }
          @if (inside().length && where() !== 'URL') { <label>Inside<select id="new-inside" (change)="where.set($any($event.target).value)"><option value="" [selected]="!where()">{{ view().target_format === 'JSON' ? 'The top level' : 'Where the others are' }}</option>@for (p of inside(); track p.path) { <option [value]="p.path" [selected]="p.path === where()">{{ p.name }}</option> }</select></label> }
          <div class="ends"><button class="btn" [disabled]="!named().trim()">Add</button><button type="button" class="btn plain" (click)="adding.set(null)">Cancel</button></div>
        </form>
      }
    </ng-template>
    @if (!still()) {
      <div class="foot">
        @if (adding() && under() < 0) { <ng-container [ngTemplateOutlet]="fresh" /> }
        @if (bareCall()) { <button class="btn plain" (click)="start('field', 'URL')"><app-icon name="plus" />Add a parameter</button> } @else { <button class="btn plain" (click)="start('field')"><app-icon name="plus" />Add a field</button> }
        @if (lined() && !bareCall()) { <button class="btn plain" title="An object with fields of its own, such as customer" (click)="start('group')"><app-icon name="plus" />Add a group</button><button class="btn plain" title="Something that can be there several times, such as items" (click)="start('list')"><app-icon name="plus" />Add a list</button> }
        @if (!guarding() && !view().checks.length && !fitting().length) { <button class="btn plain" (click)="guarding.set(true)"><app-icon name="check" />Add a check</button> }
      </div>
    }
    @if (view().checks.length || guarding() || fitting().length) {
      <section>
        <h3>Checks <small>It stops when one of them is not met</small></h3>
        <ul class="checks">
          @for (c of view().checks; track $index; let i = $index) {
            <li><button class="grow" [title]="c.condition" [attr.aria-expanded]="guarded() === i" [attr.aria-label]="'Change the check: ' + c.message" [disabled]="still()" (click)="guarding.set(false); guarded.set(guarded() === i ? -1 : i)">{{ c.message }}@if (c.when_text && !c.message.includes(c.when_text)) { &ngsp;<small>only when {{ c.when_text }}</small> }</button>@if (!still()) { <button class="ico s" [attr.aria-label]="'Remove: ' + c.message" (click)="guarded.set(-1); apply({ drop_check: i })"><app-icon name="close" /></button> }</li>
            @if (guarded() === i) { <li class="form"><app-guard [view]="view()" [guard]="c" [at]="i" (done)="check($event)" /></li> }
          }
          @for (i of fitting(); track i.id) { <li class="fits"><span class="grow"><app-icon name="rule" />{{ i.text }}<small>{{ i.why }}</small></span><button class="btn" [attr.aria-label]="'Add the check: ' + i.text" (click)="addIdea(i)">Add</button></li> }
        </ul>
        @if (guarding()) { <app-guard [view]="view()" (done)="check($event)" /> } @else if (!still()) { <button class="btn plain" (click)="guarded.set(-1); guarding.set(true)"><app-icon name="plus" />{{ view().checks.length ? 'Another one' : 'Add a check' }}</button> }
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .say-it { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: .5rem; padding: .375rem .5rem .375rem 1rem; min-height: 3.125rem; background: var(--card); border-bottom: 1px solid var(--line); border-radius: var(--round) .875rem 0 0; } .say-it > app-icon { color: var(--muted); width: 1.0625rem; height: 1.0625rem; } .say-it input { flex: 1; border: 0 !important; box-shadow: none !important; background: none; padding: .375rem 0 !important; }
    .asks { display: flex; flex-wrap: wrap; gap: .25rem; padding: .375rem .5rem; border-bottom: 1px solid var(--line); } .asks button { min-height: 1.75rem; padding: .125rem .5rem; border-radius: var(--round); color: var(--soft); font-size: .875rem; } .asks button:hover { background: var(--hover); color: var(--ink); }
    .ask { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .625rem 1rem; background: var(--ours-soft); } .ask p { font-weight: 500; margin-right: .25rem; } .ask .btn { min-height: 1.875rem; padding: .125rem .625rem; }
    .all { display: flex; align-items: center; gap: .75rem; padding: .5rem .5rem .5rem 1rem; border-bottom: 1px solid var(--line); color: var(--warn); font-weight: 500; } .all span { flex: 1; } .all .btn { min-height: 2rem; color: var(--ink); }
    h3.mono { display: flex; align-items: center; gap: .125rem; min-height: 2.5rem; padding: .625rem 1rem 0; color: var(--muted); font-weight: 500; } h3 span { margin-right: .375rem; overflow-wrap: anywhere; } h3 :is(small, .each, .said) { font-family: 'Archivo Variable', sans-serif; font-weight: 400; } .each { padding: 0 .25rem !important; border-color: transparent; background: none; color: var(--muted); font-size: .8125rem; } .each:hover, .each:focus { border-color: var(--line-strong); color: var(--ink); } h3 .ico { opacity: 0; } h3:hover .ico, h3 .ico:focus-visible { opacity: 1; } section h3 { padding: 0 0 .25rem; }
    .url { display: flex; align-items: center; gap: .125rem; padding: .625rem .5rem 0; } .whole { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: .625rem; min-height: 2.25rem; padding: .375rem .5rem; border-radius: var(--round); text-align: left; } .whole:hover { background: var(--hover); } .whole b { font-size: .8125rem; color: var(--soft); } .whole span { min-width: 0; overflow-wrap: anywhere; color: var(--soft); } .whole i { font-style: normal; font-weight: 600; color: var(--to); } .whole app-icon { align-self: center; flex: none; width: 1rem; height: 1rem; color: var(--muted); opacity: 0; } .whole:is(:hover, :focus-visible) app-icon { opacity: 1; }
    form.url { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem; margin: .625rem .5rem .25rem; padding: .75rem .875rem .875rem; border-radius: var(--round); background: var(--paper); border: 1px solid var(--line); } form.url label { display: grid; gap: .1875rem; font-size: .875rem; font-weight: 500; } form.url textarea { width: 100%; font-weight: 400; background: var(--card); overflow-wrap: anywhere; resize: vertical; } form.url p { color: var(--soft); font-size: .875rem; }
    .into { display: inline-flex; align-items: center; gap: .25rem; color: var(--ours); font-weight: 500; } .into app-icon { width: .9375rem; height: .9375rem; } .line:disabled { opacity: 1; }
    .new { display: flex; flex-wrap: wrap; align-items: end; gap: .625rem .75rem; margin: .25rem .5rem .5rem; padding: .75rem .875rem .875rem; border-radius: var(--round); background: var(--paper); border: 1px solid var(--line); } .new label { display: grid; gap: .1875rem; font-size: .875rem; font-weight: 500; } .new :is(input, select) { font-weight: 400; background: var(--card); } .new input { width: 12rem; } .new select { max-width: 15rem; } .ends { display: flex; gap: .25rem; } .foot .new { flex-basis: 100%; margin: 0 0 .25rem; }
    li { position: relative; } .line { display: grid; grid-template-columns: minmax(7rem, 1fr) minmax(6rem, 1.15fr) minmax(8rem, 1.3fr); gap: .875rem; align-items: baseline; width: 100%; padding: .4375rem 1rem; text-align: left; } .line:hover, li.open > .line { background: var(--hover); } .line:focus-visible { outline-offset: -2px; border-radius: var(--round); }
    .name { color: var(--to); font-weight: 600; overflow-wrap: anywhere; } .value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .value app-icon { width: .9375rem; height: .9375rem; margin-right: .3125rem; vertical-align: -.15rem; color: var(--good); } .none { color: var(--muted); font-style: italic; }
    .source { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: .75rem; min-width: 0; overflow-wrap: anywhere; } .source > * { min-width: 0; } .from { color: var(--from); font-weight: 500; } .to { color: var(--to); } .quiet { color: var(--muted); } .rule { color: var(--soft); font-size: .875rem; } .rule app-icon { width: .9375rem; height: .9375rem; margin-right: .3125rem; vertical-align: -.1875rem; color: var(--ours); } .if { position: absolute; right: .5rem; top: .25rem; opacity: 0; background: var(--card); color: var(--soft); } li:hover > .if, .if:focus-visible { opacity: 1; }
    .ideas { margin: 0; padding: .625rem .5rem .625rem 1rem; border: 0; border-bottom: 1px solid var(--line); background: var(--ours-soft); } .ideas .head { display: flex; align-items: center; gap: .5rem; } .ideas .head app-icon { width: 1.0625rem; height: 1.0625rem; } .ideas b { font-weight: 600; } .grow { flex: 1; } .ideas li { display: flex; align-items: center; gap: .75rem; padding: .3125rem 0; } .ideas p { flex: 1; min-width: 0; overflow-wrap: anywhere; } .ideas small { display: block; color: var(--soft); } .ideas .btn { min-height: 1.875rem; } small { font-size: .8125rem; color: var(--muted); } .lost { color: var(--bad); }
    li.check { background: var(--warn-soft); border-radius: var(--round); margin: .125rem .375rem; } li.check .line { padding-inline: .625rem; } li.check .line:hover { background: none; }
    .look { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; padding: 0 .625rem .5rem; } .look > span { color: var(--warn); font-size: .875rem; margin-right: .25rem; }
    .chip { display: inline-flex; align-items: center; gap: .375rem; max-width: min(28rem, 100%); min-height: 1.75rem; padding: .125rem .625rem; border: 1px solid var(--line-strong); border-radius: var(--round); background: var(--card); font-size: .8125rem; font-weight: 500; } .chip:hover { border-color: var(--ink); } .chip .mono { font-size: .8125rem; } .chip i { font-style: normal; font-weight: 400; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .chip app-icon { width: .875rem; height: .875rem; }
    .left { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; padding: .75rem 1rem .25rem; } .left > span { color: var(--soft); font-size: .875rem; }
    .foot { display: flex; flex-wrap: wrap; gap: .25rem; padding: .5rem; }
    section { margin: 0 1rem; padding: .875rem 0 1rem; border-top: 1px solid var(--line); } .checks li { display: flex; align-items: center; min-height: 2rem; } .checks button.grow { min-height: 2rem; padding: .1875rem .5rem; margin-left: -.5rem; border-radius: var(--round); text-align: left; overflow-wrap: anywhere; } .checks button.grow:not(:disabled):hover { background: var(--hover); } .checks button.grow:disabled { opacity: 1; } .checks small { margin-left: .5rem; } .checks .form { display: block; } .fits { gap: .75rem; padding: .3125rem .5rem; margin: .125rem -.5rem; border-radius: var(--round); background: var(--ours-soft); } .fits app-icon { width: 1rem; height: 1rem; margin-right: .375rem; vertical-align: -.1875rem; color: var(--ours); } .fits small { display: block; margin: 0; } .fits .btn { min-height: 1.875rem; } section > .btn { margin-left: -.875rem; } .nothing { padding: 1rem; color: var(--muted); }
    @media (hover: none) { h3 .ico, .if, .whole app-icon { opacity: 1; } }
    @media (max-width: 720px) { .new :is(input, select) { width: 100%; max-width: none; } .new label { flex: 1 1 100%; } .line { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: .125rem .75rem; padding-block: .625rem; } .source { grid-column: 1 / -1; } h3.mono { padding-top: 1rem; } .say-it input::placeholder { font-size: .875rem; } }
  `,
})
export class FieldTable {
  private readonly desk = inject(Desk);
  private readonly works = inject(Works);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly work = input.required<Work>();
  readonly side = input.required<Side>();
  protected readonly spoken = spoken;
  protected readonly leaf = leaf;
  protected readonly pieces = pieces;
  protected readonly sent = computed(() => this.side() === 'request');
  protected readonly desked = computed(() => this.work().sides[this.side()]!);
  protected readonly view = computed(() => this.desked().view);
  /** What is open or typed belongs to one side of one work, and stays while its values change. */
  private readonly identity = computed(() => this.work().id + this.side());
  protected readonly editing = linkedSignal<string, string>({ source: this.identity, computation: () => '' });
  protected readonly said = linkedSignal<string, string>({ source: this.identity, computation: () => '' });
  /** The editor of a field opens at its condition. */
  protected readonly begin = signal<'rule' | undefined>(undefined);
  protected readonly hidden = linkedSignal<string, boolean>({ source: this.identity, computation: () => false });
  /** Conditions that the backend found for this template. */
  protected readonly ideas = computed(() => (this.hidden() ? [] : (this.view().ideas ?? []).filter((i) => !i.check)));
  protected readonly question = signal<Asked['question']>(undefined);
  /** What was asked about the template. It stays until it is closed or something changes. */
  protected readonly answer = linkedSignal<string, Explained | undefined>({ source: computed(() => this.identity() + this.view().template), computation: () => undefined });
  /** Is this a question, and nothing to change or to look for? */
  protected readonly asking = computed(() => asks(this.said()));
  /** Only the output is known, because the template can only be changed in the code. */
  protected readonly still = computed(() => !!this.view().unreadable);
  /** What is being added, below which group, where to, and what it is called. */
  protected readonly adding = linkedSignal<string, 'field' | 'group' | 'list' | null>({ source: this.identity, computation: () => null });
  protected readonly under = signal(-1);
  protected readonly where = signal('');
  protected readonly named = signal('');
  protected readonly inner = signal('');
  protected readonly inside = computed(() => (this.lined() ? places(this.view().rows.filter((r) => !r.where)) : []));
  /** The address of a request, as people read it. Its parts stand below it. */
  protected readonly address = computed(() => (this.sent() && !this.finding() ? (this.view().url ? this.view().pattern || this.view().url! : '') : ''));
  protected readonly method = computed(() => String(this.work().settings?.['httpMethod'] ?? this.work().method));
  /** Only a URL is called, and no message is sent. */
  protected readonly bareCall = computed(() => this.sent() && !!this.view().url && asksInUrl(this.method()) && this.view().rows.every((r) => r.where));
  protected readonly retyping = linkedSignal<string, boolean>({ source: this.identity, computation: () => false });
  /** Below which group the form for a new parameter opens: the parts of the URL, or at the end when there are none. */
  protected readonly urlAt = computed(() => (this.groups()[0]?.rows[0].where ? 0 : -1));
  /** Can a field have fields of its own? ISO lines cannot. */
  protected readonly lined = computed(() => this.view().target_format !== 'ISO');
  /** A new check is being written, or one that is there is being changed: its place. */
  protected readonly guarding = linkedSignal<string, boolean>({ source: this.identity, computation: () => false });
  protected readonly guarded = linkedSignal<string, number>({ source: this.identity, computation: () => -1 });
  /** Checks that the document says and that are not there yet. */
  protected readonly fitting = computed(() => (this.still() ? [] : (this.view().ideas ?? []).filter((i) => i.check)));
  /** The list whose items are being chosen, and the condition as it is typed. */
  protected readonly choosing = linkedSignal<string, string>({ source: this.identity, computation: () => '' });
  protected readonly only = signal({ field: '', operator: 'eq', value: '' });
  protected readonly operators = OPERATORS;

  /** While the words fit a field, they are looked for. Otherwise they are something to do. */
  private readonly hits = computed(() => {
    const words = this.said().trim().toLowerCase();
    return words ? this.view().rows.filter((r) => [r.target_field, r.source_field].flatMap((name) => [bare(name), spoken(name)]).concat(r.value ?? '').some((t) => t.toLowerCase().includes(words))) : [];
  });
  protected readonly finding = computed(() => (!!this.hits().length && !this.asking()) || (!!this.said().trim() && !this.said().trim().includes(' ')));
  protected readonly groups = computed(() => grouped(this.finding() ? this.hits() : this.view().rows, this.view().target_format));

  protected clear() {
    this.said.set('');
    this.question.set(undefined);
  }
  /** What the first button of each open field does. */
  protected readonly proposed = computed(() => this.view().rows.filter((r) => r.check).map((r) => this.first(r)).filter((c) => !!c));
  private first(row: Row): Change | null {
    const target = row.target_field;
    if (row.kind === 'field') return { target, source: row.source_field };
    if (row.kind === 'rule') return { target, rule: row.rule };
    if (row.ask) return { target, ask: row.ask };
    const other = this.others(row)[0];
    return other ? { target, source: other.name } : row.kind === 'fixed' ? { target, source: row.source_field || '=' } : null;
  }
  protected takeAll() {
    return this.works.change(this.work(), this.side(), this.proposed());
  }
  protected others(row: Row) {
    return (row.suggestions ?? []).filter((n) => n !== row.source_field).slice(0, 4).map((name) => ({ name, value: this.view().sources.find((s) => s.name === name)?.value ?? '' }));
  }
  /** The list of the output that these fields stand in directly, when they are its items. */
  protected listed(row: Row) {
    const at = holder(row.target_field);
    return this.view().lists?.find((l) => at === `${bare(l.target)}.0` || (this.plain(row) && at === bare(l.target)));
  }
  /** The lists of the input that something can be sent for each of. */
  protected readonly inputs = computed(() => [...new Set(this.view().sources.flatMap((s) => [...s.name.matchAll(/\.0(?=\.|$)/g)].map((m) => s.name.slice(0, m.index))))]);
  protected reads(row: Row) {
    return row.reads!.slice(0, 3).map(spoken).join(', ') + (row.reads!.length > 3 ? ' and more' : '');
  }
  protected tip(row: Row) {
    return [spoken(row.target_field), row.sample !== null && row.same === false ? `The partner's sample has ${row.sample || 'nothing'}` : '', row.reason].filter(Boolean).join('\n');
  }

  /** Everything that can be chosen for this field. */
  show(target: string) {
    this.editing.set(target);
  }
  /** A value that a condition can stand around. */
  protected conditional(row: Row) {
    return row.kind !== 'rule' && row.kind !== 'empty' && row.kind !== 'code';
  }
  protected when(row: Row) {
    this.begin.set('rule');
    this.editing.set(row.target_field);
  }
  protected addIdea(idea: Idea) {
    return this.works.change(this.work(), this.side(), idea.changes);
  }
  /** All that do not change the same field. */
  protected addAll() {
    const taken = new Set<string>();
    const changes = this.ideas().flatMap((idea) => {
      if (idea.targets.some((t) => taken.has(t))) return [];
      idea.targets.forEach((t) => taken.add(t));
      return idea.changes;
    });
    return this.works.change(this.work(), this.side(), changes);
  }
  protected open(row: Row, at = -1) {
    this.begin.set(undefined);
    if (row.kind === 'empty') return this.start('field', bare(row.target_field) + (row.source_field === '=[]' ? '.0' : ''), at);
    this.editing.update((now) => (now === row.target_field ? '' : row.target_field));
  }
  protected async finish(change: Change | Change[] | null) {
    const inside = !!document.activeElement?.closest('app-field');
    const line = this.host.nativeElement.querySelector<HTMLElement>('li.open > .line');
    if (Array.isArray(change)) await this.works.change(this.work(), this.side(), change);
    else if (change) await this.apply(change);
    // Back to the line before the box goes, so that the next one is an arrow or a Tab away.
    if (inside) line?.focus({ preventScroll: true });
    this.editing.set('');
  }
  protected async apply(change: Change) {
    return (await this.works.change(this.work(), this.side(), [change])) === 'done';
  }
  protected async tell(words: string) {
    if (!words.trim() || (this.finding() && !words.trim().includes(' ')) || (this.still() && !asks(words))) return;
    this.question.set(undefined);
    const found = await this.works.change(this.work(), this.side(), [], words.trim());
    if (found === 'done') return this.clear();
    this.question.set(found?.question);
    if (found?.answer) {
      this.said.set('');
      this.answer.set(found.answer);
    }
  }
  protected why(row: Row) {
    return this.tell(`why is ${bare(row.target_field)} like this?`);
  }
  protected async fix(edits: Edit[]) {
    await this.apply({ code: edits });
  }
  /** The form for something new, right below the group it goes into. */
  protected start(what: 'field' | 'group' | 'list', where = '', under = -1) {
    this.editing.set('');
    this.where.set(where);
    this.under.set(under);
    this.named.set('');
    this.inner.set('');
    this.adding.set(what);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('#new-name')?.focus());
  }
  protected retype() {
    this.editing.set('');
    this.retyping.set(true);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('#whole-url')?.focus());
  }
  protected async readdress(typed: string) {
    const now = this.view();
    if (!typed.trim() || typed.trim() === (now.pattern || now.url) || (await this.apply({ address: typed.trim() }))) this.retyping.set(false);
  }
  protected make() {
    const [what, name, inner] = [this.adding(), this.named().trim(), this.inner().trim()];
    if (!name) return undefined;
    const path = [this.where(), name, what === 'list' ? '0' : '', what === 'group' ? inner || 'newField' : what === 'list' ? inner : ''].filter(Boolean).join('.');
    // At the top level of JSON is a place of its own. In XML there is one element around everything.
    return this.add(path, this.view().target_format === 'JSON' || this.where() === 'URL');
  }
  /** The new field is filled by itself when something fits. Otherwise it is opened, to choose what goes in. */
  protected async add(name: string, exact = false) {
    if (!name.trim()) return;
    const before = new Set(this.view().rows.map((r) => r.target_field));
    if (!(await this.apply({ add: name.trim(), ...(exact ? { exact } : {}) }))) return;
    this.adding.set(null);
    // The table gets the new view a moment later.
    const now = this.works.all().find((w) => w.id === this.work().id)?.sides[this.side()]?.view ?? this.view();
    const row = now.rows.find((r) => !before.has(r.target_field));
    this.editing.set(row && row.kind !== 'empty' && (row.check || row.source_field.length < 2) ? row.target_field : '');
  }
  /** One of several values, as in ["USSD", "APP"]. */
  protected plain(row: Row) {
    return /\.\d+$/.test(row.target_field);
  }
  protected into(rows: Row[], at: number) {
    const inside = holder(rows[0].target_field);
    return this.plain(rows[0]) ? void this.add(`${inside}.${rows.length}`, true) : this.start('field', inside, at);
  }
  /** The object of this field, or its whole list, with everything in it. */
  protected drop(field: string) {
    return this.apply({ target: field.split('.').slice(0, -1).join('.').replace(/\.0$/, ''), remove: true });
  }
  protected async check(change: Change | null) {
    if (change && !(await this.apply(change))) return;
    this.guarding.set(false);
    this.guarded.set(-1);
  }

  /** What each item of the input has, for choosing which of them are sent. */
  protected own(list: Filled) {
    const at = [`${list.each}.0.`, ...(this.view().source_format === 'XML' ? [`${list.each}.`] : [])];
    return this.view().sources.flatMap((s) => {
      const begin = s.name === `${list.each}.0` ? s.name : at.find((one) => s.name.startsWith(one));
      const short = begin && (s.name.slice(begin.length) || 'its value');
      return short && !/\.\d+(\.|$)/.test(short) ? [{ name: s.name, short, value: s.value ?? '' }] : [];
    });
  }
  protected sampleOf(name: string) {
    return this.view().sources.find((s) => s.name === name)?.value ?? '';
  }
  protected chosen(list: Filled) {
    const { field = '', operator = '', value } = list.only ?? {};
    return [this.own(list).find((n) => n.name === field)?.short ?? leaf(field), OPERATORS.find((o) => o[0] === operator)?.[1], Array.isArray(value) ? value.join(', ') : value].filter((said) => said !== undefined && said !== null).join(' ');
  }
  protected narrow(list: Filled) {
    const first = this.own(list)[0];
    if (!first && !list.only) return void this.desk.say(`The items of ${spoken(list.each)} have no fields in the sample.`, 'bad');
    const { field, operator, value } = list.only ?? {};
    this.only.set({ field: field ?? first.name, operator: operator ?? 'eq', value: list.only ? (Array.isArray(value) ? value.join(', ') : String(value ?? '')) : first.value });
    this.choosing.update((now) => (now === list.target ? '' : list.target));
    setTimeout(() => document.getElementById('only-field')?.focus());
  }
  protected async keep(list: Filled, all = false) {
    const { field, operator, value } = this.only();
    if (await this.apply({ target: list.target, only: all ? null : { field, operator, ...(operator.includes('exists') ? {} : { value: valueOf(operator, value.trim()) }) } })) this.choosing.set('');
  }
}
